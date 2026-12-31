"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/dialog";
import { SelectField, TextArea } from "@/components/ui/field";
import { Loaded } from "@/components/ui/load-state";
import { Badge, EmptyState, Notice, PageHeader, Panel } from "@/components/ui/panel";
import { text } from "@/lib/data";
import { formatDay, formatDuration, formatRange, MINUTE, useNow } from "@/lib/time";
import {
  type MyDuty,
  type MyShift,
  useAcceptShift,
  useCheckIn,
  useHandOver,
  useMyDuty,
  useOfferShift,
} from "@/modules/duty/api";

export default function DutyPage() {
  const duty = useMyDuty();
  return (
    <>
      <PageHeader title="My duty" />
      <Loaded query={duty}>{(data) => <DutyView duty={data} />}</Loaded>
    </>
  );
}

function DutyView({ duty }: { duty: MyDuty }) {
  const now = useNow();
  const accept = useAcceptShift();
  if (!now) return null;

  const mine = duty.shifts.filter((shift) => shift.mine);
  const offers = duty.shifts.filter((shift) => !shift.mine);
  const active = mine.filter((shift) => shift.on_duty);
  const upcoming = mine.filter(
    (shift) => !shift.checked_in_at && !shift.ended_at && Date.parse(shift.ends_at) > now,
  );
  const done = mine.filter((shift) => !active.includes(shift) && !upcoming.includes(shift));

  return (
    <>
      {offers.map((shift) => (
        <Notice
          key={shift.id}
          tone="rest"
          title={`${shift.offered_by} offers you a shift`}
          action={
            <Button
              variant="primary"
              busy={accept.isPending && accept.variables === shift.id}
              onClick={() => accept.mutate(shift.id)}
            >
              Accept shift
            </Button>
          }
        >
          {shift.post}, {formatDay(shift.starts_at)}, {formatRange(shift.starts_at, shift.ends_at)}
        </Notice>
      ))}
      {active.map((shift) => (
        <ActiveShift key={shift.id} shift={shift} now={now} />
      ))}
      <Panel title="Next shifts" flush>
        {upcoming.length ? (
          <ul className="divide-y divide-line">
            {upcoming.map((shift) => (
              <UpcomingShift key={shift.id} shift={shift} now={now} colleagues={duty.colleagues} />
            ))}
          </ul>
        ) : (
          <EmptyState title="No more shifts">
            If you expected one, ask an organiser to check the rota.
          </EmptyState>
        )}
      </Panel>
      {done.length > 0 && (
        <Panel title="Finished" flush>
          <ul className="divide-y divide-line">
            {done.map((shift) => (
              <li key={shift.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <ShiftText shift={shift} />
                <Badge tone={shift.checked_in_at ? "ok" : "late"}>
                  {shift.checked_in_at ? "Done" : "Missed"}
                </Badge>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

function ShiftText({ shift }: { shift: MyShift }) {
  return (
    <div className="min-w-0">
      <p className="font-semibold">
        {shift.post}
        {shift.building && <span className="font-normal text-muted">, {shift.building}</span>}
      </p>
      <p className="tabular text-muted text-sm">
        {formatDay(shift.starts_at)}, {formatRange(shift.starts_at, shift.ends_at)}
      </p>
    </div>
  );
}

function LastNote({ shift }: { shift: MyShift }) {
  if (!shift.last_note) return null;
  return (
    <blockquote className="border-marigold border-l-4 pl-3">
      <p className="whitespace-pre-line break-words">{shift.last_note.note}</p>
      <footer className="text-muted text-sm">Note from {shift.last_note.from}</footer>
    </blockquote>
  );
}

function ActiveShift({ shift, now }: { shift: MyShift; now: number }) {
  const [handingOver, setHandingOver] = useState(false);
  const handOver = useHandOver();
  const left = Date.parse(shift.ends_at) - now;
  return (
    <section className="flex flex-col gap-4 rounded-panel border-2 border-marigold bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-extrabold text-2xl leading-tight">{shift.post}</p>
          <p className="tabular text-muted">{formatRange(shift.starts_at, shift.ends_at)}</p>
        </div>
        <Badge tone={left > 0 ? "ok" : "late"}>
          {left > 0 ? `On duty, ${formatDuration(left)} left` : "Shift time is over"}
        </Badge>
      </div>
      <LastNote shift={shift} />
      <Button className="self-start" onClick={() => setHandingOver(true)}>
        Hand over
      </Button>
      {handingOver && (
        <FormDialog
          title={`Hand over ${shift.post}`}
          submitLabel="Hand over"
          busy={handOver.isPending}
          onClose={() => setHandingOver(false)}
          onSubmit={(form) =>
            handOver.mutate(
              { shift: shift.id, note: text(form, "note") },
              { onSuccess: () => setHandingOver(false) },
            )
          }
        >
          <p className="sm:col-span-2">
            Your replacement must check in first. After you hand over, you no longer see this post.
          </p>
          <TextArea
            wide
            label="Note for the next person (optional)"
            name="note"
            maxLength={1000}
            placeholder="For example: team Alpha is waiting for an extension board"
          />
        </FormDialog>
      )}
    </section>
  );
}

function UpcomingShift({
  shift,
  now,
  colleagues,
}: {
  shift: MyShift;
  now: number;
  colleagues: MyDuty["colleagues"];
}) {
  const [offering, setOffering] = useState(false);
  const checkIn = useCheckIn();
  const offer = useOfferShift();
  const startsIn = Date.parse(shift.starts_at) - now;
  const canCheckIn = startsIn <= 15 * MINUTE;
  return (
    <li className="flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ShiftText shift={shift} />
        <div className="flex flex-wrap items-center gap-2">
          {shift.offered_to && <Badge tone="rest">Offered to {shift.offered_to}</Badge>}
          {canCheckIn ? (
            <Button
              variant="primary"
              busy={checkIn.isPending}
              onClick={() => checkIn.mutate(shift.id)}
            >
              Check in
            </Button>
          ) : (
            <>
              <Badge>Starts in {formatDuration(startsIn)}</Badge>
              {colleagues.length > 0 && (
                <Button size="small" onClick={() => setOffering(true)}>
                  Offer to someone
                </Button>
              )}
            </>
          )}
        </div>
      </div>
      <LastNote shift={shift} />
      {offering && (
        <FormDialog
          title="Offer this shift"
          submitLabel="Offer shift"
          busy={offer.isPending}
          onClose={() => setOffering(false)}
          onSubmit={(form) =>
            offer.mutate(
              { shift: shift.id, colleague: text(form, "colleague") ?? "" },
              { onSuccess: () => setOffering(false) },
            )
          }
        >
          <p className="sm:col-span-2">
            {shift.post}, {formatDay(shift.starts_at)},{" "}
            {formatRange(shift.starts_at, shift.ends_at)}. It stays yours until they accept.
          </p>
          <SelectField wide label="Colleague" name="colleague" required defaultValue="">
            <option value="" disabled>
              Choose a person
            </option>
            {colleagues.map((person) => (
              <option key={person.id} value={person.id}>
                {person.full_name}
              </option>
            ))}
          </SelectField>
        </FormDialog>
      )}
    </li>
  );
}
