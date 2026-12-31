"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/panel";
import { plural } from "@/lib/plural";
import { allocateRooms } from "./allocate";
import { type PlanInput, useApplyRoomPlan } from "./api";

/** Shows the result before saving, so nobody is moved by surprise. */
export function AllotDialog({ input, onClose }: { input: PlanInput; onClose: () => void }) {
  const hasPlan = input.teams.some((team) => team.room_id);
  const [startOver, setStartOver] = useState(false);
  const apply = useApplyRoomPlan();
  const plan = useMemo(
    () => allocateRooms(input.teams, input.rooms, !startOver),
    [input, startOver],
  );

  const roomOf = new Map(plan.assignments.map((item) => [item.team_id, item.room_id]));
  const moved = input.teams.filter(
    (team) => team.room_id && roomOf.has(team.id) && roomOf.get(team.id) !== team.room_id,
  );
  const unplaced = input.teams.filter((team) => plan.unplaced.includes(team.id));
  const seats = input.rooms.reduce((sum, room) => sum + room.capacity, 0);
  const people = input.teams.reduce((sum, team) => sum + team.size, 0);

  return (
    <Dialog title="Allot rooms" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p>
          <strong>{plan.assignments.length}</strong> of {input.teams.length} teams get a room.{" "}
          {people} people, {seats} seats in {input.rooms.length} rooms.
        </p>
        {hasPlan && (
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 size-5 accent-[var(--ink)]"
              checked={startOver}
              onChange={(event) => setStartOver(event.target.checked)}
            />
            <span>
              Start over for every team
              <span className="block text-muted text-sm">
                Without this, teams keep their room and only new teams are placed.
              </span>
            </span>
          </label>
        )}
        {moved.length > 0 && (
          <Notice
            tone="out"
            title={`${plural(moved.length, "team changes", "teams change")} rooms`}
          >
            Tell them with an announcement after saving.
          </Notice>
        )}
        {unplaced.length > 0 && (
          <Notice tone="late" title={`${plural(unplaced.length, "team does", "teams do")} not fit`}>
            Add rooms or seats:{" "}
            {unplaced
              .slice(0, 8)
              .map((team) => `${team.name} (${team.size})`)
              .join(", ")}
            {unplaced.length > 8 && ` and ${unplaced.length - 8} more`}
          </Notice>
        )}
        {input.without_team > 0 && (
          <Notice title={`${plural(input.without_team, "person is", "people are")} not in a team`}>
            They get a room once you add them to a team.
          </Notice>
        )}
        <footer className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!plan.assignments.length}
            busy={apply.isPending}
            onClick={() => apply.mutate(plan.assignments, { onSuccess: onClose })}
          >
            Save allotment
          </Button>
        </footer>
      </div>
    </Dialog>
  );
}
