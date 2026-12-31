import type { EventTimes, ScheduleItem } from "./feed";

const HOUR = 3_600_000;

type Draft = Omit<ScheduleItem, "id" | "location">;

// Hours after the start, for a 24-hour event. Longer or shorter events are scaled.
const DAY_PLAN: [title: string, kind: Draft["kind"], from: number, to: number][] = [
  ["Opening ceremony", "ceremony", 0, 1],
  ["Hacking, round 1", "hacking", 1, 4],
  ["Lunch", "meal", 4, 5],
  ["Hacking, round 2", "hacking", 5, 10],
  ["Dinner", "meal", 10, 11],
  ["Night hacking", "hacking", 11, 21],
  ["Breakfast", "meal", 21, 22],
  ["Judging", "judging", 22, 23.5],
  ["Results and closing", "ceremony", 23.5, 24],
];

/** A starting schedule that organisers can then edit. */
export function scheduleTemplate(event: Pick<EventTimes, "starts_at" | "ends_at">): Draft[] {
  const start = Date.parse(event.starts_at);
  const scale = (Date.parse(event.ends_at) - start) / (24 * HOUR);
  const at = (hour: number) => new Date(start + hour * HOUR * scale).toISOString();
  return DAY_PLAN.map(([title, kind, from, to]) => ({
    title,
    kind,
    starts_at: at(from),
    ends_at: at(to),
  }));
}
