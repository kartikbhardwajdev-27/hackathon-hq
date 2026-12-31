"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/dialog";
import { Segmented, SelectField, TextField } from "@/components/ui/field";
import { Loaded, Loading } from "@/components/ui/load-state";
import { EmptyState, PageHeader, Panel } from "@/components/ui/panel";
import { text, useDeleteRow, useSaveRow } from "@/lib/data";
import { formatDayTime, fromLocalInput, toLocalInput, useNow } from "@/lib/time";
import {
  CHECKPOINT_LABEL,
  type Checkpoint,
  type CheckpointKind,
  useCheckpoints,
} from "@/modules/attendance/checkpoints";
import { type AdminShift, useAdminDuty } from "@/modules/duty/api";
import { RotaChart } from "@/modules/duty/rota-chart";
import { RotaDialog } from "@/modules/duty/rota-dialog";
import { useSettings } from "@/modules/event/settings";
import { useStaff } from "@/modules/people/api";
import { useRooms } from "@/modules/rooms/api";

const DUTY_KEYS = ["admin-duty", "overview"];

type Kind = "room" | "checkpoint";
type Named = { id: string; name: string };
type Open =
  | { view: "rota" }
  | { view: "shift"; shift?: AdminShift }
  | { view: "checkpoint"; checkpoint?: Checkpoint };

export default function AdminDutyPage() {
  const [kind, setKind] = useState<Kind>("room");
  const [open, setOpen] = useState<Open>();
  const settings = useSettings();
  const rooms = useRooms();
  const checkpoints = useCheckpoints();
  const staff = useStaff();
  const duty = useAdminDuty();
  const now = useNow();
  const close = () => setOpen(undefined);

  const event = settings.data;
  const posts: Named[] =
    kind === "room"
      ? (rooms.data ?? []).filter((room) => room.is_active)
      : (checkpoints.data ?? []);
  const role = kind === "room" ? "coordinator" : "volunteer";
  const members = (staff.data ?? []).filter((person) => person.role === role);
  const people: Named[] = members.flatMap((person) =>
    person.user_id ? [{ id: person.user_id, name: person.full_name }] : [],
  );
  const ready = event && posts.length > 0 && people.length > 0;

  return (
    <>
      <PageHeader
        title="Duty"
        action={
          <>
            <Button disabled={!ready} onClick={() => setOpen({ view: "shift" })}>
              Add a shift
            </Button>
            <Button variant="primary" disabled={!ready} onClick={() => setOpen({ view: "rota" })}>
              Make rota
            </Button>
          </>
        }
      >
        Coordinators look after rooms. Volunteers scan at checkpoints.
      </PageHeader>
      <Segmented
        label="Kind of duty"
        value={kind}
        onChange={setKind}
        options={[
          { value: "room", label: "Rooms" },
          { value: "checkpoint", label: "Checkpoints" },
        ]}
      />
      {kind === "checkpoint" && (
        <Checkpoints
          list={checkpoints.data ?? []}
          onOpen={(checkpoint) => setOpen({ view: "checkpoint", checkpoint })}
        />
      )}
      <Loaded query={duty}>
        {(shifts) => {
          if (settings.isPending || rooms.isPending || checkpoints.isPending || staff.isPending) {
            return <Loading />;
          }
          if (!event) {
            return (
              <Missing
                title="Set the event times first"
                href="/admin/settings"
                link="Open settings"
              >
                The rota covers the hackathon from start to end.
              </Missing>
            );
          }
          if (!posts.length) {
            return kind === "room" ? (
              <Missing title="Add rooms first" href="/admin/rooms" link="Open rooms">
                Each room gets a coordinator for every hour.
              </Missing>
            ) : null;
          }
          if (!people.length) {
            return (
              <Missing
                title={`No ${role}s have signed in yet`}
                href="/admin/people"
                link="Open people"
              >
                {members.length
                  ? `${members.length} ${role}s are on the staff list. They appear here after they sign in once.`
                  : `Add ${role}s to the staff list, then ask them to sign in once.`}
              </Missing>
            );
          }
          return (
            <Panel title={kind === "room" ? "Room rota" : "Checkpoint rota"} flush>
              <RotaChart
                posts={posts}
                shifts={shifts}
                event={event}
                now={now}
                onSelect={(shift) => setOpen({ view: "shift", shift })}
              />
            </Panel>
          );
        }}
      </Loaded>
      {open?.view === "rota" && event && (
        <RotaDialog
          kind={kind}
          posts={posts}
          people={people}
          event={event}
          shifts={duty.data ?? []}
          onClose={close}
        />
      )}
      {open?.view === "shift" && event && (
        <ShiftDialog
          kind={kind}
          shift={open.shift}
          posts={posts}
          people={people}
          defaultStart={event.starts_at}
          onClose={close}
        />
      )}
      {open?.view === "checkpoint" && (
        <CheckpointDialog checkpoint={open.checkpoint} onClose={close} />
      )}
    </>
  );
}

function Missing(props: { title: string; href: string; link: string; children: string }) {
  return (
    <Panel flush>
      <EmptyState
        title={props.title}
        action={
          <Link prefetch={false} href={props.href} className={buttonClass("primary")}>
            {props.link}
          </Link>
        }
      >
        {props.children}
      </EmptyState>
    </Panel>
  );
}

function ShiftDialog({
  kind,
  shift,
  posts,
  people,
  defaultStart,
  onClose,
}: {
  kind: Kind;
  shift?: AdminShift;
  posts: Named[];
  people: Named[];
  defaultStart: string;
  onClose: () => void;
}) {
  const save = useSaveRow("duty_shifts", { refresh: DUTY_KEYS, done: "Shift saved" });
  const remove = useDeleteRow("duty_shifts", { refresh: DUTY_KEYS, done: "Shift deleted" });
  const started = Boolean(shift?.checked_in_at);
  return (
    <FormDialog
      title={shift ? `${shift.post}, ${formatDayTime(shift.starts_at)}` : "Add a shift"}
      submitLabel="Save shift"
      busy={save.isPending || remove.isPending}
      onClose={onClose}
      onDelete={
        shift && !started ? () => remove.mutate(shift.id, { onSuccess: onClose }) : undefined
      }
      onSubmit={(form) => {
        const post = text(form, "post");
        save.mutate(
          {
            id: shift?.id,
            user_id: text(form, "user"),
            room_id: kind === "room" ? post : null,
            checkpoint_id: kind === "checkpoint" ? post : null,
            starts_at: fromLocalInput(text(form, "starts_at") ?? ""),
            ends_at: fromLocalInput(text(form, "ends_at") ?? ""),
          },
          { onSuccess: onClose },
        );
      }}
    >
      {shift?.handover_note && (
        <p className="sm:col-span-2">
          <strong>Handover note:</strong> {shift.handover_note}
        </p>
      )}
      <SelectField label="Person" name="user" defaultValue={shift?.user_id ?? ""} required>
        <option value="" disabled>
          Choose a person
        </option>
        {people.map((person) => (
          <option key={person.id} value={person.id}>
            {person.name}
          </option>
        ))}
      </SelectField>
      <SelectField
        label={kind === "room" ? "Room" : "Checkpoint"}
        name="post"
        defaultValue={shift?.room_id ?? shift?.checkpoint_id ?? ""}
        required
      >
        <option value="" disabled>
          Choose a place
        </option>
        {posts.map((post) => (
          <option key={post.id} value={post.id}>
            {post.name}
          </option>
        ))}
      </SelectField>
      <TextField
        label="Starts"
        name="starts_at"
        type="datetime-local"
        defaultValue={toLocalInput(shift?.starts_at ?? defaultStart)}
        required
      />
      <TextField
        label="Ends"
        name="ends_at"
        type="datetime-local"
        defaultValue={toLocalInput(shift?.ends_at ?? Date.parse(defaultStart) + 4 * 3_600_000)}
        required
      />
    </FormDialog>
  );
}

function Checkpoints({
  list,
  onOpen,
}: {
  list: Checkpoint[];
  onOpen: (checkpoint?: Checkpoint) => void;
}) {
  return (
    <Panel
      title="Checkpoints"
      flush
      action={
        <Button size="small" onClick={() => onOpen()}>
          Add checkpoint
        </Button>
      }
    >
      {list.length ? (
        <ul className="divide-y divide-line">
          {list.map((checkpoint) => (
            <li key={checkpoint.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span>
                <span className="block font-semibold">{checkpoint.name}</span>
                <span className="block text-muted text-sm">
                  {CHECKPOINT_LABEL[checkpoint.kind]}
                </span>
              </span>
              <Button
                size="small"
                aria-label={`Edit ${checkpoint.name}`}
                onClick={() => onOpen(checkpoint)}
              >
                Edit
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No checkpoints yet">
          Add one for each gate and each meal, such as “Main gate” or “Dinner, day 1”.
        </EmptyState>
      )}
    </Panel>
  );
}

function CheckpointDialog({
  checkpoint,
  onClose,
}: {
  checkpoint?: Checkpoint;
  onClose: () => void;
}) {
  const options = { refresh: ["checkpoints", ...DUTY_KEYS] };
  const save = useSaveRow("checkpoints", { ...options, done: "Checkpoint saved" });
  const remove = useDeleteRow("checkpoints", { ...options, done: "Checkpoint deleted" });
  return (
    <FormDialog
      title={checkpoint ? `Edit ${checkpoint.name}` : "Add checkpoint"}
      submitLabel="Save checkpoint"
      busy={save.isPending || remove.isPending}
      onClose={onClose}
      onDelete={checkpoint && (() => remove.mutate(checkpoint.id, { onSuccess: onClose }))}
      onSubmit={(form) =>
        save.mutate(
          { id: checkpoint?.id, name: text(form, "name"), kind: text(form, "kind") },
          { onSuccess: onClose },
        )
      }
    >
      <TextField label="Name" name="name" defaultValue={checkpoint?.name} maxLength={80} required />
      <SelectField label="Kind" name="kind" defaultValue={checkpoint?.kind ?? "gate"}>
        {(Object.keys(CHECKPOINT_LABEL) as CheckpointKind[]).map((kind) => (
          <option key={kind} value={kind}>
            {CHECKPOINT_LABEL[kind]}
          </option>
        ))}
      </SelectField>
    </FormDialog>
  );
}
