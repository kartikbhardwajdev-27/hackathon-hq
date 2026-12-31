"use client";

import { cx } from "@/components/ui/cx";
import { formatRange, formatTime, HOUR, MINUTE } from "@/lib/time";
import type { EventTimes } from "@/modules/event/feed";
import { percentBetween } from "@/modules/event/phase";
import type { AdminShift } from "./api";

type Post = { id: string; name: string };

/** Every post as one line across the whole event, with its shifts side by side. */
export function RotaChart({
  posts,
  shifts,
  event,
  now,
  onSelect,
}: {
  posts: Post[];
  shifts: AdminShift[];
  event: Pick<EventTimes, "starts_at" | "ends_at">;
  now: number;
  onSelect: (shift: AdminShift) => void;
}) {
  const place = (at: string | number) => percentBetween(at, event.starts_at, event.ends_at);
  const start = Date.parse(event.starts_at);
  const hours = Math.round((Date.parse(event.ends_at) - start) / HOUR);
  const step = hours > 36 ? 6 : 3;
  const ticks = Array.from({ length: Math.ceil(hours / step) }, (_, i) => start + i * step * HOUR);
  const during = now > start && now < Date.parse(event.ends_at);

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[56rem]">
        <div className="grid grid-cols-[10rem_1fr] border-line border-b">
          <span />
          <div className="relative h-8 text-muted text-sm">
            {ticks.map((tick) => (
              <span
                key={tick}
                className="tabular absolute top-1.5 border-line border-l pl-1"
                style={{ left: `${place(tick)}%` }}
              >
                {formatTime(tick)}
              </span>
            ))}
          </div>
        </div>
        {posts.map((post) => (
          <div
            key={post.id}
            className="grid grid-cols-[10rem_1fr] border-line border-b last:border-b-0"
          >
            <p className="sticky left-0 z-10 flex items-center border-line border-r bg-surface px-3 font-semibold text-sm">
              {post.name}
            </p>
            <div className="relative h-14">
              {shifts
                .filter((shift) => (shift.room_id ?? shift.checkpoint_id) === post.id)
                .map((shift) => {
                  const left = place(shift.starts_at);
                  return (
                    <button
                      key={shift.id}
                      type="button"
                      onClick={() => onSelect(shift)}
                      aria-label={`${shift.full_name}, ${post.name}, ${formatRange(shift.starts_at, shift.ends_at)}, ${shiftState(shift, now).label}`}
                      className={cx(
                        "absolute inset-y-1 overflow-hidden rounded-[4px] border-2 border-surface px-2 text-left text-sm hover:brightness-95",
                        shiftState(shift, now).colour,
                      )}
                      style={{ left: `${left}%`, width: `${place(shift.ends_at) - left}%` }}
                    >
                      <span className="block truncate font-semibold">{shift.full_name}</span>
                      <span className="block truncate text-xs">{shiftState(shift, now).label}</span>
                    </button>
                  );
                })}
              {during && (
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 w-1 bg-marigold"
                  style={{ left: `${place(now)}%` }}
                />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function shiftState(shift: AdminShift, now: number): { label: string; colour: string } {
  if (shift.ended_at) return { label: "Handed over", colour: "bg-sunk text-muted" };
  if (shift.checked_in_at) {
    return now > Date.parse(shift.ends_at)
      ? { label: "Not handed over", colour: "bg-out-soft text-out" }
      : { label: "On duty", colour: "bg-ok-soft text-ok" };
  }
  if (now > Date.parse(shift.ends_at)) return { label: "Missed", colour: "bg-late-soft text-late" };
  if (now > Date.parse(shift.starts_at) + 10 * MINUTE) {
    return { label: "Late", colour: "bg-late-soft text-late" };
  }
  return { label: "Planned", colour: "bg-rest-soft text-rest" };
}
