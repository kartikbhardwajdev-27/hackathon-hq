import { ScreenPlan } from "@/components/ScreenPlan";

export default function JudgingPage() {
  return (
    <ScreenPlan
      title="Judging"
      items={["Submitted projects", "Score each criterion from 0 to 10", "Edit your own scores"]}
    />
  );
}
