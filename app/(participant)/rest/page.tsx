import { ScreenPlan } from "@/components/ScreenPlan";

export default function RestPage() {
  return (
    <ScreenPlan
      title="My rest"
      items={[
        "Time left in the current rest",
        "When the next rest is allowed",
        "Reminder 15 minutes before the end, and an alarm at the end",
      ]}
    />
  );
}
