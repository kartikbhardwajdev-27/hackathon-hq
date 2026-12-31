"use client";

import { useQuery } from "@tanstack/react-query";
import { rpc, useAction } from "@/lib/data";
import { plural } from "@/lib/plural";
import { EVERY, KEEP_OFFLINE } from "@/lib/query";
import type { CheckpointKind } from "@/modules/attendance/checkpoints";
import type { Shift } from "./rota";

export type MyShift = {
  id: string;
  post: string;
  building: string | null;
  room_id: string | null;
  checkpoint_id: string | null;
  checkpoint_kind: CheckpointKind | null;
  starts_at: string;
  ends_at: string;
  checked_in_at: string | null;
  ended_at: string | null;
  on_duty: boolean;
  mine: boolean;
  offered_to: string | null;
  offered_by: string | null;
  last_note: { note: string; from: string; at: string } | null;
};

export type MyDuty = { shifts: MyShift[]; colleagues: { id: string; full_name: string }[] };

export type AdminShift = {
  id: string;
  user_id: string;
  full_name: string;
  room_id: string | null;
  checkpoint_id: string | null;
  post: string;
  starts_at: string;
  ends_at: string;
  checked_in_at: string | null;
  ended_at: string | null;
  handover_note: string | null;
};

export const useMyDuty = (enabled = true) =>
  useQuery({
    queryKey: ["my-duty"],
    enabled,
    meta: KEEP_OFFLINE, // the scanner needs its checkpoint without internet
    refetchInterval: EVERY.minute,
    queryFn: () => rpc<MyDuty>("my_duty"),
  });

export const useAdminDuty = () =>
  useQuery({
    queryKey: ["admin-duty"],
    refetchInterval: EVERY.minute,
    queryFn: () => rpc<AdminShift[]>("admin_duty"),
  });

const refresh = ["my-duty", "admin-duty", "room-board", "overview"];

export const useCheckIn = () =>
  useAction((shift: string) => rpc("check_in_duty", { shift }), {
    refresh,
    done: "Checked in. You are on duty.",
  });
export const useHandOver = () =>
  useAction((input: { shift: string; note: string | null }) => rpc("hand_over_duty", input), {
    refresh,
    done: "Duty handed over",
  });
export const useOfferShift = () =>
  useAction((input: { shift: string; colleague: string }) => rpc("offer_shift", input), {
    refresh,
    done: "Shift offered. It stays yours until they accept.",
  });
export const useAcceptShift = () =>
  useAction((shift: string) => rpc("accept_shift", { shift }), {
    refresh,
    done: "The shift is now yours",
  });
export const useApplyRota = () =>
  useAction(
    (input: { kind: "room" | "checkpoint"; shifts: Shift[] }) => rpc<number>("apply_rota", input),
    { refresh, done: (saved) => `Rota saved with ${plural(saved, "shift")}` },
  );
