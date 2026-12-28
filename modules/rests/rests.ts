// Rest actions for the coordinator's room screen. The rules (first rest, 2-hour
// limit, gap, right room) are enforced in supabase/migrations/0004_rest_and_duty.sql,
// so changing this file cannot bypass them.
import type { SupabaseClient } from "@supabase/supabase-js";

async function call(supabase: SupabaseClient, name: string, args?: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error([error.message, error.details].filter(Boolean).join(". "));
  return data;
}

export const startRest = (supabase: SupabaseClient, person: string, overrideReason?: string) =>
  call(supabase, "start_rest", { person, override_reason: overrideReason ?? null });

export const endRest = (supabase: SupabaseClient, rest: string) =>
  call(supabase, "end_rest", { rest });

export const alarmTeam = (supabase: SupabaseClient, rest: string) =>
  call(supabase, "alarm_team", { rest });

/** For participants: when their next rest is allowed. */
export const myRestStatus = (supabase: SupabaseClient) => call(supabase, "my_rest_status");
