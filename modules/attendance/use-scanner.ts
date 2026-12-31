"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { playSuccess, playWarning } from "@/lib/alarm";
import { rpc } from "@/lib/data";
import { queryClient } from "@/lib/query";
import { serverNow } from "@/lib/time";
import type { Checkpoint } from "./checkpoints";
import { importPublicKey, verifyPass } from "./pass-token";
import {
  type Direction,
  queueScan,
  rejectedScans,
  type ScanResult,
  syncScans,
  waitingScans,
} from "./scan-queue";

export type Outcome = {
  tone: "ok" | "out" | "late" | "neutral";
  title: string;
  detail: string;
};

const RETRY_EVERY = 20_000;

let publicKey: Promise<CryptoKey> | undefined;
function passKey() {
  publicKey ??= importPublicKey(JSON.parse(process.env.NEXT_PUBLIC_PASS_PUBLIC_KEY ?? "null"));
  return publicKey;
}

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

export function describe(
  result: ScanResult,
  checkpoint: Checkpoint,
  direction: Direction,
): Outcome {
  const title = result.full_name ?? "Pass read";
  const team = result.team ?? "No team";
  switch (result.status) {
    case "duplicate_meal":
      return {
        tone: "late",
        title: `${title} has already eaten`,
        detail: result.previous
          ? `${team}. ${checkpoint.name} was scanned at ${timeOf(result.previous.at)}.`
          : `${team}. ${checkpoint.name} was already scanned.`,
      };
    case "unknown":
      return {
        tone: "late",
        title: "Not on the participant list",
        detail: "Send this person to the registration desk.",
      };
    case "not_allowed":
      return {
        tone: "late",
        title: "Not saved",
        detail: "You are not on duty at this checkpoint now. Check your Duty screen.",
      };
    default: {
      if (checkpoint.kind === "gate" && result.previous?.direction === direction) {
        const place = direction === "in" ? "inside" : "outside";
        return {
          tone: "out",
          title: `${title} was already ${place}`,
          detail: `${team}. Since ${timeOf(result.previous.at)}. Check that the pass is theirs.`,
        };
      }
      const verb =
        checkpoint.kind === "gate" ? (direction === "in" ? "Going in" : "Going out") : "Recorded";
      return { tone: "ok", title, detail: `${team}. ${verb}.` };
    }
  }
}

/** Saves scans on the phone, sends them when possible, and explains each result. */
export function useScanner(userId: string) {
  const [outcome, setOutcome] = useState<Outcome>();
  const [waiting, setWaiting] = useState(0);
  const [rejected, setRejected] = useState(0);
  const syncing = useRef<Promise<ScanResult[]> | undefined>(undefined);

  const count = useCallback(async () => {
    setWaiting((await waitingScans(userId)).length);
    setRejected((await rejectedScans()).length);
  }, [userId]);

  /** One sync at a time. A scan made during a sync is sent by the next one. */
  const sync = useCallback(async () => {
    const previous = syncing.current;
    const next = (async () => {
      await previous?.catch(() => undefined);
      return syncScans(userId, (batch) => rpc<ScanResult[]>("record_scans", { batch }));
    })();
    syncing.current = next;
    try {
      const results = await next;
      if (results.length > 0) void queryClient.invalidateQueries({ queryKey: ["overview"] });
      return results;
    } finally {
      await count();
    }
  }, [userId, count]);

  useEffect(() => {
    const quietly = () => void sync().catch(() => undefined);
    quietly();
    const timer = setInterval(quietly, RETRY_EVERY);
    window.addEventListener("online", quietly);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", quietly);
    };
  }, [sync]);

  const show = useCallback((next: Outcome) => {
    setOutcome(next);
    if (next.tone === "ok" || next.tone === "neutral") playSuccess();
    else playWarning();
  }, []);

  const record = useCallback(
    async (participantId: string, checkpoint: Checkpoint, direction: Direction) => {
      const scan = await queueScan({
        user_id: userId,
        participant_id: participantId,
        checkpoint_id: checkpoint.id,
        direction: checkpoint.kind === "gate" ? direction : "in",
        scanned_at: new Date(serverNow()).toISOString(),
      });
      try {
        const result = (await sync()).find((item) => item.scan_id === scan.id);
        if (result) show(describe(result, checkpoint, direction));
      } catch {
        show({
          tone: "neutral",
          title: "Valid pass, saved on this phone",
          detail: "There is no connection. It will be sent by itself later.",
        });
      }
    },
    [userId, sync, show],
  );

  const scanCode = useCallback(
    async (code: string, checkpoint: Checkpoint, direction: Direction) => {
      const participantId = await verifyPass(code, await passKey());
      if (participantId) await record(participantId, checkpoint, direction);
      else {
        show({
          tone: "late",
          title: "Not a valid pass",
          detail: "This QR code was not made by Hackathon HQ. Find the person by name instead.",
        });
      }
    },
    [record, show],
  );

  return { outcome, waiting, rejected, record, scanCode, refreshCounts: count };
}
