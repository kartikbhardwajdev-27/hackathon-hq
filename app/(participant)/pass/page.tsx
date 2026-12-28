import { ScreenPlan } from "@/components/ScreenPlan";

export default function PassPage() {
  return (
    <ScreenPlan
      title="My pass"
      items={["Signed QR code that works offline", "Name and team, for the volunteer to check"]}
    />
  );
}
