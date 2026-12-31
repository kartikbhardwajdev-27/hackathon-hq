"use client";

import { cx } from "@/components/ui/cx";
import { formatClock, formatTime, HOUR, useNow } from "@/lib/time";
import { type EventTimes, type ScheduleItem, type ScheduleKind, useFeed } from "./feed";
import { currentPhase, percentBetween } from "./phase";

const KIND_COLOUR: Record<ScheduleKind, string> = {
  ceremony: "bg-[#dfe5f2]",
  hacking: "bg-[#5f73a6]",
  break: "bg-[#8f9bff]",
  meal: "bg-[#4fbf92]",
  judging: "bg-[#e58a3c]",
};

/** The board at the top of every screen: what is on now, and how long is left. */
export function EventBoard({ large = false }: { large?: boolean }) {
  const { data: feed } = useFeed();
  const now = useNow();
  const event = feed?.event;

  if (!event || !now) {
    return (
      <div className={cx("text-on-board", large ? "py-6" : "py-3")}>
        <p className={cx("font-bold", large ? "text-4xl" : "text-lg")}>
          {event?.name ?? "Hackathon HQ"}
        </p>
        <p className="text-on-board-muted">
          {feed && !event ? "Event times will appear here soon." : "\u00a0"}
        </p>
      </div>
    );
  }

  const phase = currentPhase(event, feed.schedule, now);
  return (
    <div className={cx("text-on-board", large ? "space-y-6 py-6" : "space-y-2.5 py-3")}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <div className="min-w-0">
          <p className="truncate text-on-board-muted text-sm">{event.name}</p>
          <p className={cx("font-bold leading-tight", large ? "text-3xl" : "text-lg")}>
            {phase.label}
          </p>
        </div>
        {phase.state !== "finished" && (
          <p className="flex items-baseline gap-2">
            <span
              className={cx(
                "figures font-extrabold leading-none",
                large ? "text-6xl sm:text-7xl" : "text-3xl",
              )}
            >
              {formatClock(Date.parse(phase.countdownTo) - now)}
            </span>
            <span className="text-on-board-muted text-sm">{phase.countdownLabel}</span>
          </p>
        )}
      </div>
      <DayStrip event={event} schedule={feed.schedule} now={now} tall={large} />
    </div>
  );
}

/** The whole event as one strip. The marigold marker is "now". */
export function DayStrip({
  event,
  schedule,
  now,
  tall = false,
}: {
  event: EventTimes;
  schedule: ScheduleItem[];
  now: number;
  tall?: boolean;
}) {
  const place = (at: string | number) => percentBetween(at, event.starts_at, event.ends_at);
  const position = place(now);
  const start = Date.parse(event.starts_at);
  const hours = Math.round((Date.parse(event.ends_at) - start) / HOUR);
  const step = hours > 36 ? 12 : hours > 12 ? 6 : 3;
  const ticks = Array.from(
    { length: Math.floor(hours / step) + 1 },
    (_, i) => start + i * step * HOUR,
  );

  return (
    <div
      role="img"
      aria-label={`${event.name}: ${formatTime(event.starts_at)} to ${formatTime(event.ends_at)}, ${Math.round(position)}% complete`}
    >
      <div
        className={cx(
          "relative overflow-hidden rounded-[3px] bg-board-line",
          tall ? "h-10" : "h-2.5",
        )}
      >
        {schedule.map((item) => {
          const left = place(item.starts_at);
          return (
            <span
              key={item.id}
              className={cx("absolute inset-y-0 border-board border-r", KIND_COLOUR[item.kind])}
              style={{ left: `${left}%`, width: `${place(item.ends_at) - left}%` }}
            />
          );
        })}
        <span className="absolute inset-y-0 left-0 bg-board/65" style={{ width: `${position}%` }} />
        <span
          className={cx("-translate-x-1/2 absolute inset-y-0 bg-marigold", tall ? "w-1.5" : "w-1")}
          style={{ left: `clamp(2px, ${position}%, calc(100% - 2px))` }}
        />
      </div>
      {tall && (
        <div className="relative mt-2 h-5 text-on-board-muted text-sm">
          {ticks.map((tick, index) => (
            <span
              key={tick}
              className={cx(
                "tabular absolute whitespace-nowrap",
                index === ticks.length - 1 && "-translate-x-full",
                // On a phone there is room only for the first and last time.
                index > 0 && index < ticks.length - 1 && "-translate-x-1/2 hidden sm:block",
              )}
              style={{ left: `${place(tick)}%` }}
            >
              {formatTime(tick)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
