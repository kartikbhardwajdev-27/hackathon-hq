import { ScreenPlan } from "@/components/ScreenPlan";

export default function AdminDutyPage() {
  return (
    <ScreenPlan
      title="Duty rota"
      items={[
        "Generate a fair rota for the whole event",
        "Rooms with nobody checked in right now",
        "Reassign a shift, and see swaps",
        "Rest and event rules: first rest, limit, gap",
      ]}
    />
  );
}
