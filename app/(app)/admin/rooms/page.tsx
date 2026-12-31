"use client";

import { Shuffle } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { FormDialog } from "@/components/ui/dialog";
import { SelectField, TextArea, TextField } from "@/components/ui/field";
import { Loaded } from "@/components/ui/load-state";
import { Badge, EmptyState, PageHeader, Panel } from "@/components/ui/panel";
import { text, useAction, useDeleteRow, useSaveRow } from "@/lib/data";
import { unwrap } from "@/lib/errors";
import { plural } from "@/lib/plural";
import { supabase } from "@/lib/supabase";
import { AllotDialog } from "@/modules/rooms/allot-dialog";
import {
  type PlanInput,
  ROOM_KEYS,
  type RoomRow,
  useApplyRoomPlan,
  useRoomPlan,
  useRooms,
} from "@/modules/rooms/api";
import { readRoomLines } from "@/modules/rooms/read-rooms";

type Open = "add" | "allot" | "move" | RoomRow;

export default function RoomsPage() {
  const rooms = useRooms();
  const plan = useRoomPlan();
  const [open, setOpen] = useState<Open>();
  const close = () => setOpen(undefined);
  return (
    <>
      <PageHeader
        title="Rooms"
        action={
          <>
            <Button onClick={() => setOpen("add")}>Add rooms</Button>
            {plan.data?.teams.some((team) => team.room_id) && (
              <Button onClick={() => setOpen("move")}>Move a team</Button>
            )}
            <Button
              variant="primary"
              icon={<Shuffle className="size-4" />}
              disabled={!plan.data?.rooms.length || !plan.data.teams.length}
              onClick={() => setOpen("allot")}
            >
              Allot rooms
            </Button>
          </>
        }
      >
        Teams are never split, and a room is never given more people than it has seats.
      </PageHeader>
      <Loaded query={rooms}>
        {(list) => (
          <Loaded query={plan}>
            {(input) =>
              list.length ? (
                <RoomList rooms={list} input={input} onSelect={setOpen} />
              ) : (
                <Panel flush>
                  <EmptyState
                    title="No rooms yet"
                    action={
                      <Button variant="primary" onClick={() => setOpen("add")}>
                        Add rooms
                      </Button>
                    }
                  >
                    Add every room with its number of seats. Then allot all teams in one step.
                  </EmptyState>
                </Panel>
              )
            }
          </Loaded>
        )}
      </Loaded>
      {open === "add" && <AddRooms onClose={close} />}
      {open === "allot" && plan.data && <AllotDialog input={plan.data} onClose={close} />}
      {open === "move" && plan.data && <MoveTeam input={plan.data} onClose={close} />}
      {typeof open === "object" && <EditRoom room={open} onClose={close} />}
    </>
  );
}

function RoomList({
  rooms,
  input,
  onSelect,
}: {
  rooms: RoomRow[];
  input: PlanInput;
  onSelect: (room: RoomRow) => void;
}) {
  const waiting = input.teams.filter((team) => !team.room_id);
  return (
    <>
      {waiting.length > 0 && (
        <Panel title={`Teams without a room (${waiting.length})`}>
          <p className="flex flex-wrap gap-1.5">
            {waiting.slice(0, 40).map((team) => (
              <Badge key={team.id}>
                {team.name} ({team.size})
              </Badge>
            ))}
            {waiting.length > 40 && <span>and {waiting.length - 40} more</span>}
          </p>
        </Panel>
      )}
      <Panel title={plural(rooms.length, "room")} flush>
        <ul className="divide-y divide-line">
          {rooms.map((room) => {
            const teams = input.teams.filter((team) => team.room_id === room.id);
            const people = teams.reduce((sum, team) => sum + team.size, 0);
            return (
              <li key={room.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
                <div className="min-w-40 flex-1">
                  <p className="font-bold">
                    {room.name} {!room.is_active && <Badge>Not in use</Badge>}
                  </p>
                  <p className="text-muted text-sm">{room.building}</p>
                </div>
                <div className="w-44">
                  <p className="tabular text-sm">
                    <strong>{people}</strong> of {room.capacity} seats,{" "}
                    {plural(teams.length, "team")}
                  </p>
                  <div className="mt-1 h-2 overflow-hidden rounded-[3px] bg-sunk" aria-hidden>
                    <div
                      className={cx("h-full", people > room.capacity ? "bg-late" : "bg-ok")}
                      style={{ width: `${Math.min(100, (people / room.capacity) * 100)}%` }}
                    />
                  </div>
                </div>
                <Button
                  size="small"
                  aria-label={`Edit ${room.name}`}
                  onClick={() => onSelect(room)}
                >
                  Edit
                </Button>
              </li>
            );
          })}
        </ul>
      </Panel>
    </>
  );
}

function AddRooms({ onClose }: { onClose: () => void }) {
  const add = useAction(
    async (lines: string) => {
      const rooms = readRoomLines(lines);
      unwrap(await supabase().from("rooms").insert(rooms));
      return rooms.length;
    },
    { refresh: ROOM_KEYS, done: (count) => `${plural(count, "room")} added` },
  );
  return (
    <FormDialog
      title="Add rooms"
      submitLabel="Add rooms"
      busy={add.isPending}
      onClose={onClose}
      onSubmit={(form) => add.mutate(text(form, "rooms") ?? "", { onSuccess: onClose })}
    >
      <TextArea
        wide
        label="One room on each line: name, building, seats"
        name="rooms"
        rows={8}
        placeholder={"Lab 1, Block B, 40\nLab 2, Block B, 40\nSeminar Hall, Block C, 120"}
        hint="You can paste this from a sheet. The building is optional."
        autoFocus
        required
      />
    </FormDialog>
  );
}

function EditRoom({ room, onClose }: { room: RoomRow; onClose: () => void }) {
  const save = useSaveRow("rooms", { refresh: ROOM_KEYS, done: "Room saved" });
  const remove = useDeleteRow("rooms", { refresh: ROOM_KEYS, done: "Room deleted" });
  return (
    <FormDialog
      title={`Edit ${room.name}`}
      submitLabel="Save"
      busy={save.isPending || remove.isPending}
      onClose={onClose}
      onDelete={() => remove.mutate(room.id, { onSuccess: onClose })}
      onSubmit={(form) =>
        save.mutate(
          {
            id: room.id,
            name: text(form, "name"),
            building: text(form, "building"),
            capacity: Number(text(form, "capacity")),
            is_active: text(form, "is_active") === "true",
          },
          { onSuccess: onClose },
        )
      }
    >
      <TextField label="Name" name="name" defaultValue={room.name} maxLength={80} required />
      <TextField
        label="Building"
        name="building"
        defaultValue={room.building ?? ""}
        maxLength={80}
      />
      <TextField
        label="Seats"
        name="capacity"
        type="number"
        min={1}
        max={2000}
        defaultValue={room.capacity}
        required
      />
      <SelectField label="In use" name="is_active" defaultValue={String(room.is_active)}>
        <option value="true">Yes</option>
        <option value="false">No, skip it when allotting</option>
      </SelectField>
    </FormDialog>
  );
}

function MoveTeam({ input, onClose }: { input: PlanInput; onClose: () => void }) {
  const apply = useApplyRoomPlan();
  function move(form: FormData) {
    const team = text(form, "team");
    const room = text(form, "room");
    if (!team || !room) return;
    const assignments = input.teams
      .filter((item) => item.room_id && item.id !== team)
      .map((item) => ({ team_id: item.id, room_id: item.room_id as string }));
    apply.mutate([...assignments, { team_id: team, room_id: room }], { onSuccess: onClose });
  }
  const roomName = new Map(input.rooms.map((room) => [room.id, room.name]));
  return (
    <FormDialog
      title="Move a team"
      submitLabel="Move team"
      busy={apply.isPending}
      onClose={onClose}
      onSubmit={move}
    >
      <SelectField label="Team" name="team" defaultValue="" required>
        <option value="" disabled>
          Choose a team
        </option>
        {input.teams.map((team) => (
          <option key={team.id} value={team.id}>
            {team.name} ({team.size}), {(team.room_id && roomName.get(team.room_id)) ?? "no room"}
          </option>
        ))}
      </SelectField>
      <SelectField label="New room" name="room" defaultValue="" required>
        <option value="" disabled>
          Choose a room
        </option>
        {input.rooms.map((room) => {
          const taken = input.teams
            .filter((team) => team.room_id === room.id)
            .reduce((sum, team) => sum + team.size, 0);
          return (
            <option key={room.id} value={room.id}>
              {room.name}, {Math.max(0, room.capacity - taken)} seats free
            </option>
          );
        })}
      </SelectField>
    </FormDialog>
  );
}
