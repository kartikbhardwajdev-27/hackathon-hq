"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/panel";
import { plural } from "@/lib/plural";
import { formatDayTime, HOUR, serverNow } from "@/lib/time";
import type { EventTimes } from "@/modules/event/feed";
import { type AdminShift, useApplyRota } from "./api";
import { buildRota } from "./rota";

type Named = { id: string; name: string };

/** Builds a rota, shows what it means, and saves it only when the admin agrees. */
export function RotaDialog({
  kind,
  posts,
  people,
  event,
  shifts,
  onClose,
}: {
  kind: "room" | "checkpoint";
  posts: Named[];
  people: Named[];
  event: Pick<EventTimes, "starts_at" | "ends_at">;
  shifts: AdminShift[];
  onClose: () => void;
}) {
  const [shiftHours, setShiftHours] = useState(4);
  const [breakHours, setBreakHours] = useState(4);
  const [now] = useState(serverNow);
  const apply = useApplyRota();
  const valid = shiftHours >= 1 && shiftHours <= 24 && breakHours >= 0 && breakHours <= 24;

  // The same shifts that the database keeps: everything that has started.
  const started = useMemo(
    () =>
      shifts.flatMap((shift) => {
        const post_id = kind === "room" ? shift.room_id : shift.checkpoint_id;
        const kept = shift.checked_in_at !== null || Date.parse(shift.starts_at) <= now;
        return post_id && kept ? [{ ...shift, post_id }] : [];
      }),
    [shifts, kind, now],
  );

  const rota = useMemo(
    () =>
      valid
        ? buildRota({
            people: people.map((person) => person.id),
            posts: posts.map((post) => post.id),
            startsAt: event.starts_at,
            endsAt: event.ends_at,
            shiftHours,
            breakHours,
            started,
            now,
          })
        : { shifts: [], uncovered: [] },
    [valid, people, posts, event, shiftHours, breakHours, started, now],
  );

  const hours = people.map((person) =>
    rota.shifts
      .filter((shift) => shift.user_id === person.id)
      .reduce(
        (sum, shift) => sum + (Date.parse(shift.ends_at) - Date.parse(shift.starts_at)) / HOUR,
        0,
      ),
  );
  const who = kind === "room" ? "coordinators" : "volunteers";
  const place = kind === "room" ? "rooms" : "checkpoints";
  const firstGap = rota.uncovered[0];
  // While one group works, the others rest, so this many groups are needed.
  const needed = posts.length * Math.ceil((shiftHours + breakHours) / Math.max(1, shiftHours));

  return (
    <Dialog
      title={kind === "room" ? "Make the room rota" : "Make the checkpoint rota"}
      onClose={onClose}
    >
      <div className="flex flex-col gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Hours in one shift"
            type="number"
            min={1}
            max={24}
            value={shiftHours}
            onChange={(change) => setShiftHours(Number(change.target.value))}
          />
          <TextField
            label="Free hours between shifts"
            type="number"
            min={0}
            max={24}
            value={breakHours}
            onChange={(change) => setBreakHours(Number(change.target.value))}
          />
        </div>
        {valid && (
          <p>
            <strong>{rota.shifts.length}</strong> shifts for {people.length} {who} in {posts.length}{" "}
            {place}.{" "}
            {hours.length > 0 &&
              `Each person works ${Math.min(...hours)} to ${Math.max(...hours)} hours in these shifts.`}
          </p>
        )}
        {rota.uncovered.length > 0 && firstGap && (
          <Notice
            tone="late"
            title={`${plural(rota.uncovered.length, "shift has", "shifts have")} nobody`}
          >
            You need about {needed} {who} for these hours and have {people.length}. The first gap is{" "}
            {posts.find((post) => post.id === firstGap.post_id)?.name},{" "}
            {formatDayTime(firstGap.starts_at)}. Add {who}, or change the hours.
          </Notice>
        )}
        <p className="text-muted text-sm">
          Saving replaces every shift that has not started yet. Only people who have signed in to
          the app at least once are included.
        </p>
        <footer className="flex flex-wrap justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!rota.shifts.length}
            busy={apply.isPending}
            onClick={() => apply.mutate({ kind, shifts: rota.shifts }, { onSuccess: onClose })}
          >
            {rota.uncovered.length ? "Save with gaps" : "Save rota"}
          </Button>
        </footer>
      </div>
    </Dialog>
  );
}
