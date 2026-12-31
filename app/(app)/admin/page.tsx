"use client";

import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Loaded } from "@/components/ui/load-state";
import { Badge, EmptyState, Notice, PageHeader, Panel } from "@/components/ui/panel";
import { plural } from "@/lib/plural";
import { formatDuration, useNow } from "@/lib/time";
import { SetupChecklist } from "@/modules/event/setup-checklist";
import { type Overview, type RoomStatus, useOverview } from "@/modules/rooms/api";

export default function OverviewPage() {
  const overview = useOverview();
  return (
    <>
      <PageHeader title="Overview" />
      <SetupChecklist overview={overview.data} />
      <Loaded query={overview}>
        {(data) => (
          <>
            <Headcount data={data} />
            <Attention data={data} />
            <Rooms rooms={data.rooms} />
          </>
        )}
      </Loaded>
    </>
  );
}

/** Everyone who registered, as one bar split by where they are now. */
function Headcount({ data }: { data: Overview }) {
  const working = Math.max(0, data.inside - data.resting);
  const notArrived = data.registered - data.arrived;
  const parts = [
    { label: "Inside and working", count: working, bar: "bg-ok" },
    { label: "Resting", count: data.resting, bar: "bg-rest" },
    { label: "Outside", count: data.outside, bar: "bg-marigold" },
    { label: "Not arrived", count: notArrived, bar: "bg-line" },
  ];
  return (
    <section className="rounded-panel border border-line bg-surface p-4 sm:p-5">
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span className="figures font-extrabold text-5xl">{data.inside}</span>
        <span className="text-lg">
          people inside, of {data.registered} registered in {data.teams} teams
        </span>
      </p>
      <div className="my-4 flex h-6 gap-0.5 overflow-hidden rounded-[4px] bg-sunk" aria-hidden>
        {parts.map(
          (part) =>
            part.count > 0 && (
              <span key={part.label} className={part.bar} style={{ flexGrow: part.count }} />
            ),
        )}
      </div>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        {parts.map((part) => (
          <li key={part.label} className="flex items-start gap-2.5">
            <span className={cx("mt-1.5 size-3.5 shrink-0 rounded-[3px]", part.bar)} aria-hidden />
            <div>
              <p className="text-muted text-sm">{part.label}</p>
              <p className="tabular font-bold text-xl">{part.count}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 border-line border-t pt-3 text-muted text-sm">
        {data.logged_in} have signed in to the app. {data.submitted} of {data.teams} teams have
        submitted a project.
      </p>
    </section>
  );
}

function Attention({ data }: { data: Overview }) {
  const now = useNow();
  const unstaffed = data.rooms.filter((room) => room.should_be_staffed && !room.on_duty);
  const overfull = data.rooms.filter((room) => room.allotted > room.capacity);
  const overdueRooms = data.rooms.filter((room) => room.overdue > 0);
  const calm =
    !data.emergencies &&
    !overdueRooms.length &&
    !unstaffed.length &&
    !overfull.length &&
    !data.long_breaks.length &&
    !data.open_tickets;

  return (
    <Panel title="Needs attention" flush>
      {calm ? (
        <EmptyState title="Nothing needs attention">
          Overdue rests, empty posts, long breaks and help requests appear here.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {data.emergencies > 0 && (
            <Row
              tone="late"
              title={plural(data.emergencies, "open emergency report")}
              href="/admin/help-desk"
              link="Open help desk"
            />
          )}
          {overdueRooms.map((room) => (
            <Row
              key={room.id}
              tone="late"
              title={`${room.overdue} over the rest limit in ${room.name}`}
              detail={room.on_duty ? `On duty: ${room.on_duty}` : "Nobody is on duty there"}
              href={`/room?id=${room.id}`}
              link="Open room"
            />
          ))}
          {unstaffed.length > 0 && (
            <Row
              tone="late"
              title={`${plural(unstaffed.length, "room has", "rooms have")} nobody on duty`}
              detail={unstaffed.map((room) => room.name).join(", ")}
              href="/admin/duty"
              link="Open duty"
            />
          )}
          {overfull.length > 0 && (
            <Row
              tone="out"
              title="Some rooms have more people than seats"
              detail={overfull
                .map((room) => `${room.name} (${room.allotted} of ${room.capacity})`)
                .join(", ")}
              href="/admin/rooms"
              link="Open rooms"
            />
          )}
          {data.open_tickets > data.emergencies && (
            <Row
              tone="out"
              title={plural(data.open_tickets - data.emergencies, "open help request")}
              href="/admin/help-desk"
              link="Open help desk"
            />
          )}
          {data.long_breaks.length > 0 && (
            <li className="border-l-[6px] border-l-marigold px-4 py-3">
              <details>
                <summary className="cursor-pointer font-semibold">
                  {data.long_breaks.length}
                  {data.long_breaks.length === 50 && " or more"} outside for longer than the break
                  limit
                </summary>
                <ul className="mt-2 divide-y divide-line">
                  {data.long_breaks.map((person) => (
                    <li key={person.id} className="flex justify-between gap-4 py-2 text-sm">
                      <span>
                        {person.full_name}
                        <span className="text-muted">
                          {[person.team, person.room].filter(Boolean).map((part) => `, ${part}`)}
                        </span>
                      </span>
                      <span className="tabular">
                        {now > 0 && formatDuration(now - Date.parse(person.left_at))}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          )}
        </ul>
      )}
    </Panel>
  );
}

function Row({
  tone,
  title,
  detail,
  href,
  link,
}: {
  tone: "late" | "out";
  title: string;
  detail?: string;
  href: string;
  link: string;
}) {
  return (
    <li
      className={cx(
        "flex flex-wrap items-center justify-between gap-3 border-l-[6px] px-4 py-3",
        tone === "late" ? "border-l-late" : "border-l-marigold",
      )}
    >
      <div className="min-w-0 flex-1 basis-60">
        <p className="font-semibold">{title}</p>
        {detail && <p className="text-muted text-sm">{detail}</p>}
      </div>
      <Link prefetch={false} href={href} className={buttonClass("secondary", "small")}>
        {link}
      </Link>
    </li>
  );
}

function Rooms({ rooms }: { rooms: RoomStatus[] }) {
  if (!rooms.length) {
    return (
      <Notice
        title="No rooms yet"
        action={
          <Link prefetch={false} href="/admin/rooms" className={buttonClass("primary", "small")}>
            Add rooms
          </Link>
        }
      />
    );
  }
  return (
    <Panel title={`Rooms (${rooms.length})`} flush>
      <ul className="grid sm:grid-cols-2 lg:grid-cols-3">
        {rooms.map((room) => (
          <li key={room.id} className="-mb-px -mr-px border-line border-r border-b">
            <Link
              prefetch={false}
              href={`/room?id=${room.id}`}
              className="flex h-full flex-col gap-2 p-4 hover:bg-sunk"
            >
              <span className="flex items-start justify-between gap-2">
                <span>
                  <span className="block font-bold">{room.name}</span>
                  <span className="block text-muted text-sm">
                    {room.on_duty ?? (room.should_be_staffed ? "Nobody on duty" : "No duty now")}
                  </span>
                </span>
                <span className="tabular text-right text-sm">
                  <strong className="text-lg">{room.inside}</strong> of {room.allotted} inside
                </span>
              </span>
              <span className="flex flex-wrap gap-1.5">
                {room.overdue > 0 && <Badge tone="late">{room.overdue} overdue</Badge>}
                {room.resting - room.overdue > 0 && (
                  <Badge tone="rest">{room.resting - room.overdue} resting</Badge>
                )}
                {room.tickets > 0 && <Badge tone="out">{room.tickets} help</Badge>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
