import { ScreenPlan } from "@/components/ScreenPlan";

export default function AdminPage() {
  return (
    <ScreenPlan
      title="Organiser dashboard"
      items={[
        "Live headcount: inside, outside, not arrived",
        "People outside for longer than the break limit",
        "Run and review the room allotment",
        "Send an announcement",
        "Edit the schedule",
        "Open help tickets",
      ]}
    />
  );
}
