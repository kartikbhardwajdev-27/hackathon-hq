import { ScreenPlan } from "@/components/ScreenPlan";

export default function TeamPage() {
  return (
    <ScreenPlan
      title="My team and room"
      items={["Team members", "Allotted room and building", "Project submission links"]}
    />
  );
}
