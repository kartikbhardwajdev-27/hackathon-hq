import type { EventTimes, ScheduleItem } from "./feed";

export type Phase = {
  state: "before" | "running" | "finished";
  /** What is happening now, such as "Hacking" or "Dinner". */
  label: string;
  countdownLabel: string;
  countdownTo: string;
};

/** What to show on the board at the top of every screen. */
export function currentPhase(event: EventTimes, schedule: ScheduleItem[], now: number): Phase {
  if (now < Date.parse(event.starts_at)) {
    return {
      state: "before",
      label: "Not started yet",
      countdownLabel: "until start",
      countdownTo: event.starts_at,
    };
  }
  if (now >= Date.parse(event.ends_at)) {
    return {
      state: "finished",
      label: "Finished",
      countdownLabel: "",
      countdownTo: event.ends_at,
    };
  }
  // If two items overlap, the one that started last is the more specific one.
  const current = schedule
    .filter((item) => Date.parse(item.starts_at) <= now && now < Date.parse(item.ends_at))
    .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at))[0];
  return {
    state: "running",
    label: current?.title ?? "In progress",
    countdownLabel: "left",
    countdownTo: event.ends_at,
  };
}

/** Where a moment falls between two others, from 0 to 100. */
export function percentBetween(at: string | number, from: string | number, to: string | number) {
  const [a, f, t] = [at, from, to].map((value) => new Date(value).getTime());
  return Math.min(100, Math.max(0, ((a - f) / (t - f)) * 100));
}
