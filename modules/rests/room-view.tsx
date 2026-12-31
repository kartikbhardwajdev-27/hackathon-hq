"use client";

import { BellRing, Phone } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { FormDialog } from "@/components/ui/dialog";
import { TextArea } from "@/components/ui/field";
import { Badge, EmptyState, PageHeader, Panel } from "@/components/ui/panel";
import { useRinging, useWakeLock } from "@/lib/alarm";
import { text } from "@/lib/data";
import { formatClock, formatDuration, formatTime, MINUTE, useNow } from "@/lib/time";
import { TicketList } from "@/modules/help/ticket-list";
import { type Person, type RoomBoard, useAlarmTeam, useEndRest, useStartRest } from "./api";
import { RestBar } from "./rest-bar";

type Resting = Person & { rest: NonNullable<Person["rest"]> };

/** One room: who is resting, who is outside, and who needs help. */
export function RoomView({ board, onDuty }: { board: RoomBoard; onDuty: boolean }) {
  const now = useNow();
  const [silenced, setSilenced] = useState<string[]>([]);
  useWakeLock(onDuty);

  const resting = board.people
    .filter((person): person is Resting => person.rest !== null)
    .sort((a, b) => a.rest.due_at.localeCompare(b.rest.due_at));
  const overdue = resting.filter(({ rest }) => now > 0 && Date.parse(rest.due_at) <= now);
  const ringing =
    onDuty && overdue.some(({ rest }) => !rest.alarmed_at && !silenced.includes(rest.id));
  useRinging(ringing);

  const outside = board.people.filter((person) => person.gate?.direction === "out");
  return (
    <>
      <PageHeader
        title={board.name}
        action={
          ringing && (
            <Button
              variant="danger"
              onClick={() =>
                setSilenced((list) => [...list, ...overdue.map(({ rest }) => rest.id)])
              }
            >
              Stop the sound
            </Button>
          )
        }
      >
        {`${board.people.length} people, ${resting.length} resting, ${outside.length} outside.`}
        {!onDuty &&
          (board.on_duty.length
            ? ` On duty: ${board.on_duty.join(", ")}.`
            : " Nobody is on duty here now.")}
      </PageHeader>

      {board.tickets.length > 0 && (
        <Panel title="Help requests" flush>
          <TicketList tickets={board.tickets} />
        </Panel>
      )}

      <Panel title={`Resting now (${resting.length})`} flush>
        {resting.length ? (
          <ul className="divide-y divide-line">
            {resting.map((person) => (
              <RestRow key={person.id} person={person} now={now} />
            ))}
          </ul>
        ) : (
          <EmptyState title="Nobody is resting">
            Start a rest from the list below when a participant asks.
          </EmptyState>
        )}
      </Panel>

      <Panel title={`Everyone in this room (${board.people.length})`} flush>
        {board.people.length ? (
          <People people={board.people} breakLimit={board.break_limit_minutes ?? 30} now={now} />
        ) : (
          <EmptyState title="No teams are allotted to this room yet" />
        )}
      </Panel>
    </>
  );
}

function RestRow({ person, now }: { person: Resting; now: number }) {
  const { rest } = person;
  const end = useEndRest();
  const alarm = useAlarmTeam();
  const left = Date.parse(rest.due_at) - now;
  const late = now > 0 && left <= 0;
  return (
    <li className={cx("flex flex-col gap-3 px-4 py-4", late && "bg-late-soft")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold text-lg leading-tight">{person.full_name}</p>
          <p className="text-muted text-sm">
            {person.team}, since {formatTime(rest.started_at)}
            {rest.override_reason && `. Early rest: ${rest.override_reason}`}
          </p>
        </div>
        {now > 0 && (
          <p className="text-right">
            <span
              className={cx("figures font-extrabold text-2xl", late ? "text-late" : "text-rest")}
            >
              {formatClock(Math.abs(left))}
            </span>
            <span className="block text-muted text-sm">{late ? "over the limit" : "left"}</span>
          </p>
        )}
      </div>
      <RestBar from={rest.started_at} to={rest.due_at} now={now} />
      <div className="flex flex-wrap gap-2">
        {late && (
          <Button
            variant="danger"
            icon={<BellRing className="size-5" />}
            busy={alarm.isPending}
            onClick={() => alarm.mutate(rest.id)}
          >
            {rest.alarmed_at
              ? `Alarmed at ${formatTime(rest.alarmed_at)}. Alarm again`
              : "Alarm the team"}
          </Button>
        )}
        <Button busy={end.isPending} onClick={() => end.mutate(rest.id)}>
          {person.full_name.split(" ")[0]} is back
        </Button>
      </div>
    </li>
  );
}

function People({
  people,
  breakLimit,
  now,
}: {
  people: Person[];
  breakLimit: number;
  now: number;
}) {
  const [overriding, setOverriding] = useState<Person>();
  const start = useStartRest();
  const teams = new Map<string, Person[]>();
  for (const person of people) {
    teams.set(person.team, [...(teams.get(person.team) ?? []), person]);
  }
  return (
    <>
      {[...teams].map(([team, members]) => (
        <section key={team} className="border-line border-b last:border-b-0">
          <h3 className="bg-sunk px-4 py-1.5 font-semibold text-sm">{team}</h3>
          <ul className="divide-y divide-line">
            {members.map((person) => (
              <li
                key={person.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-medium">
                    {person.full_name}
                    {person.phone && (
                      <a
                        href={`tel:${person.phone}`}
                        aria-label={`Call ${person.full_name}`}
                        className="grid size-9 place-items-center rounded-control text-muted hover:bg-sunk"
                      >
                        <Phone className="size-4" />
                      </a>
                    )}
                  </p>
                  <Whereabouts person={person} breakLimit={breakLimit} now={now} />
                </div>
                {!person.rest && (
                  <Button
                    size="small"
                    busy={start.isPending && start.variables.person === person.id}
                    onClick={() =>
                      isBlocked(person, now)
                        ? setOverriding(person)
                        : start.mutate({ person: person.id })
                    }
                  >
                    Start rest
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {overriding && (
        <FormDialog
          title={`Early rest for ${overriding.full_name}?`}
          submitLabel="Start early rest"
          busy={start.isPending}
          onClose={() => setOverriding(undefined)}
          onSubmit={(form) =>
            start.mutate(
              { person: overriding.id, override_reason: text(form, "reason") ?? undefined },
              { onSuccess: () => setOverriding(undefined) },
            )
          }
        >
          <p className="sm:col-span-2">
            <strong>{overriding.blocked}.</strong>{" "}
            {overriding.allowed_at &&
              `The next rest is allowed from ${formatTime(overriding.allowed_at)}. `}
            Use this only if they are unwell or you have a good reason. Organisers can see it.
          </p>
          <TextArea wide label="Reason" name="reason" maxLength={300} autoFocus required />
        </FormDialog>
      )}
    </>
  );
}

/** The wait may have ended since the board was last refreshed. */
const isBlocked = (person: Person, now: number) =>
  person.blocked !== null && !(person.allowed_at && now >= Date.parse(person.allowed_at));

function Whereabouts({
  person,
  breakLimit,
  now,
}: {
  person: Person;
  breakLimit: number;
  now: number;
}) {
  if (person.rest) return <Badge tone="rest">Resting</Badge>;
  if (!person.gate) return <Badge>Not arrived</Badge>;
  if (person.gate.direction === "in") return <Badge tone="ok">Inside</Badge>;
  const away = now - Date.parse(person.gate.at);
  const tooLong = now > 0 && away > breakLimit * MINUTE;
  return (
    <Badge tone={tooLong ? "late" : "out"}>
      Outside{now > 0 && ` for ${formatDuration(away)}`}
    </Badge>
  );
}
