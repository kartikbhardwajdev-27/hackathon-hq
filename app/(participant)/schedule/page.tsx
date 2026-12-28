import { ScreenPlan } from "@/components/ScreenPlan";

export default function SchedulePage() {
  return (
    <ScreenPlan
      title="Schedule and timer"
      items={["Countdown to the end of hacking", "Current and next break or meal", "Latest announcements"]}
    />
  );
}
