import { ScreenPlan } from "@/components/ScreenPlan";

export default function HelpPage() {
  return (
    <ScreenPlan
      title="Help desk"
      items={["Raise a ticket for Wi-Fi, power, medical or mentor help", "See who is coming"]}
    />
  );
}
