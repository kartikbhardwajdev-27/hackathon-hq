import type { SupabaseClient } from "@supabase/supabase-js";

/** The single live channel shared by every client: announcements and schedule changes. */
export function listenLive(
  supabase: SupabaseClient,
  onChange: (event: string, payload: unknown) => void,
  onConnected: () => void, // refetch here, to catch anything missed while offline
) {
  const channel = supabase
    .channel("event:live", { config: { private: true } })
    .on("broadcast", { event: "*" }, (message) => onChange(message.event, message.payload))
    .subscribe((status) => {
      if (status === "SUBSCRIBED") onConnected();
    });
  return () => void supabase.removeChannel(channel);
}
