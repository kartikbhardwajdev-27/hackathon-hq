import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Instant personal alerts, for staff only: overdue rests, duty reminders, emergencies.
 * The free plan allows 200 live connections, so the database refuses everyone else.
 * Participants and judges use lib/feed.ts instead.
 */
export function listenStaffAlerts(
  supabase: SupabaseClient,
  userId: string,
  onNotification: (payload: unknown) => void,
  onConnected: () => void, // refetch unread notifications here
) {
  const channel = supabase
    .channel(`user:${userId}`, { config: { private: true } })
    .on("broadcast", { event: "notification" }, (message) => onNotification(message.payload))
    .subscribe((status) => {
      if (status === "SUBSCRIBED") onConnected();
    });
  return () => void supabase.removeChannel(channel);
}
