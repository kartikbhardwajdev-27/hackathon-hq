"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { playWarning, useRinging } from "@/lib/alarm";
import { queryClient } from "@/lib/query";
import { MINUTE, useNow } from "@/lib/time";
import { showToast } from "@/lib/toast";
import { useFeed } from "@/modules/event/feed";
import { type Home, useHome } from "./home";

const WARN_BEFORE = 15 * MINUTE;

/** Rings on this phone when the participant's rest ends, or their team is alarmed. */
export function RestAlerts() {
  const { data: home } = useHome();
  return home ? <Alerts home={home} /> : null;
}

function Alerts({ home }: { home: Home }) {
  const { data: feed } = useFeed();
  const now = useNow();
  const [silenced, setSilenced] = useState<string>();

  const due = home.rest.current?.due_at;
  const left = due && now ? Date.parse(due) - now : undefined;
  const overdue = left !== undefined && left <= 0;
  const endingSoon = left !== undefined && left > 0 && left <= WARN_BEFORE;
  const teamAlarm = Boolean(home.team && feed?.alarmed_teams.includes(home.team.id));

  useEffect(() => {
    if (!endingSoon) return;
    playWarning();
    showToast("Your rest ends in less than 15 minutes. Get ready to return.", "out");
  }, [endingSoon]);

  // The team may have been alarmed because of a rest this phone has not heard about yet.
  useEffect(() => {
    if (teamAlarm) void queryClient.invalidateQueries({ queryKey: ["home"] });
  }, [teamAlarm]);

  const alarm = overdue ? `rest-${due}` : teamAlarm ? "team" : undefined;
  const ringing = alarm !== undefined && alarm !== silenced;
  useRinging(ringing);

  // Once an alarm has cleared, the next one must ring again.
  useEffect(() => {
    if (!alarm) setSilenced(undefined);
  }, [alarm]);

  if (!ringing) return null;
  return (
    <Dialog title="Rest time is over" onClose={() => setSilenced(alarm)}>
      <div className="flex flex-col gap-5">
        <p className="text-lg">
          {overdue
            ? "Your rest limit has passed. Return to your team and tell your room coordinator."
            : "Someone in your team is resting past the limit. Wake them and tell your room coordinator."}
        </p>
        <Button variant="danger" size="large" onClick={() => setSilenced(alarm)}>
          Stop the sound
        </Button>
      </div>
    </Dialog>
  );
}
