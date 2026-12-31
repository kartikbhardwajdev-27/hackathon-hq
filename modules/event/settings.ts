"use client";

import { useQuery } from "@tanstack/react-query";
import { useAction } from "@/lib/data";
import { unwrap } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import type { ScheduleItem } from "./feed";

export type Settings = {
  name: string;
  starts_at: string;
  ends_at: string;
  submissions_close_at: string;
  first_rest_after_minutes: number;
  max_rest_minutes: number;
  rest_gap_minutes: number;
  escalate_after_minutes: number;
  break_limit_minutes: number;
  min_team_awake: number;
  feed_seconds: number;
  judging_open: boolean;
  judging_criteria: string[];
};

/** The event's rules, or null before an admin has set them. */
export const useSettings = () =>
  useQuery({
    queryKey: ["settings"],
    queryFn: async () =>
      unwrap(await supabase().from("event_settings").select("*").maybeSingle()) as Settings | null,
  });

export const useSaveSettings = (done = "Settings saved") =>
  useAction(
    async ({ exists, ...values }: Partial<Settings> & { exists: boolean }) => {
      const table = supabase().from("event_settings");
      unwrap(await (exists ? table.update(values).eq("id", true) : table.insert(values)));
    },
    { refresh: ["settings", "feed", "overview"], done },
  );

/** Read from the database, not the shared feed, so an admin sees changes at once. */
export const useSchedule = () =>
  useQuery({
    queryKey: ["schedule"],
    queryFn: async () =>
      (unwrap(
        await supabase()
          .from("schedule_items")
          .select("id, title, kind, location, starts_at, ends_at")
          .order("starts_at"),
      ) ?? []) as ScheduleItem[],
  });
