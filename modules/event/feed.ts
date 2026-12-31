"use client";

import { useQuery } from "@tanstack/react-query";
import { AppError, toAppError } from "@/lib/errors";
import { KEEP_OFFLINE } from "@/lib/query";

export type ScheduleKind = "ceremony" | "hacking" | "break" | "meal" | "judging";
export type ScheduleItem = {
  id: string;
  title: string;
  kind: ScheduleKind;
  location: string | null;
  starts_at: string;
  ends_at: string;
};
export type EventTimes = {
  name: string;
  starts_at: string;
  ends_at: string;
  submissions_close_at: string;
};
export type Announcement = { id: string; title: string; body: string; created_at: string };

export type Feed = {
  event: EventTimes | null;
  announcements: Announcement[];
  schedule: ScheduleItem[];
  alarmed_teams: string[]; // team IDs only: a phone rings if its own team is listed
  next_check_seconds: number; // admins can slow every phone down during the event
};

async function fetchFeed(): Promise<Feed> {
  const response = await fetch("/api/feed").catch((error: Error) => {
    throw toAppError(error);
  });
  if (!response.ok) throw new AppError("The latest updates could not be loaded.");
  return response.json();
}

// Each phone waits a little longer or shorter than the others, so that they do not
// all ask at once. It must stay the same while the app is open: a new value on every
// render would restart the timer, and the feed would never refresh.
const SPREAD = 0.8 + Math.random() * 0.4;

/**
 * The shared feed. Every phone checks it about every 90 seconds, and only while the
 * app is on screen.
 */
export function useFeed() {
  return useQuery({
    queryKey: ["feed"],
    queryFn: fetchFeed,
    meta: KEEP_OFFLINE,
    staleTime: 20_000,
    refetchInterval: (query) =>
      Math.max(15, query.state.data?.next_check_seconds ?? 90) * 1000 * SPREAD,
  });
}
