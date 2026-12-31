"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { playWarning } from "@/lib/alarm";
import { useAction } from "@/lib/data";
import { unwrap } from "@/lib/errors";
import { EVERY, queryClient } from "@/lib/query";
import { supabase } from "@/lib/supabase";
import { type Profile, useProfile } from "@/modules/session/session";

type Notification = {
  id: string;
  kind: "rest" | "duty" | "help" | "emergency";
  title: string;
  body: string;
  created_at: string;
};

export const receivesAlerts = (profile: Profile) =>
  ["volunteer", "coordinator", "admin"].includes(profile.role);

/** Which screens to refresh when an alert arrives. */
const AFFECTED = ["alerts", "room-board", "overview", "help-desk", "my-duty", "admin-duty"];

/** Unread alerts for staff. They arrive at once over the live connection. */
export function StaffAlerts() {
  const profile = useProfile();
  const alerts = useQuery({
    queryKey: ["alerts", profile.id],
    // A slow check as well, in case the live connection is down.
    refetchInterval: EVERY.minute,
    queryFn: async () =>
      (unwrap(
        await supabase()
          .from("notifications")
          .select("id, kind, title, body, created_at")
          .is("read_at", null)
          .order("created_at", { ascending: false })
          .limit(20),
      ) ?? []) as Notification[],
  });

  useEffect(() => {
    const refresh = () => {
      for (const key of AFFECTED) void queryClient.invalidateQueries({ queryKey: [key] });
    };
    const channel = supabase()
      .channel(`user:${profile.id}`, { config: { private: true } })
      .on("broadcast", { event: "notification" }, () => {
        playWarning();
        refresh();
      })
      // After a reconnect, fetch anything that was missed.
      .subscribe((status) => status === "SUBSCRIBED" && refresh());
    return () => void supabase().removeChannel(channel);
  }, [profile.id]);

  const markRead = useAction(
    async (ids: string[]) => {
      unwrap(
        await supabase()
          .from("notifications")
          .update({ read_at: new Date().toISOString() })
          .in("id", ids),
      );
    },
    { refresh: ["alerts"] },
  );

  if (!alerts.data?.length) return null;
  const urgent = (kind: Notification["kind"]) => kind === "emergency" || kind === "rest";
  return (
    <section
      aria-label="Alerts"
      aria-live="assertive"
      className="overflow-hidden rounded-panel border-2 border-late bg-surface"
    >
      <ul className="divide-y divide-line">
        {alerts.data.map((alert) => (
          <li
            key={alert.id}
            className={cx(
              "flex items-center justify-between gap-3 px-4 py-2.5",
              urgent(alert.kind) && "bg-late-soft",
            )}
          >
            <div className="min-w-0">
              <p className={cx("font-bold", urgent(alert.kind) && "text-late")}>{alert.title}</p>
              <p className="break-words text-sm">{alert.body}</p>
            </div>
            <Button size="small" onClick={() => markRead.mutate([alert.id])}>
              Seen
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
