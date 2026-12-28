import { ScreenPlan } from "@/components/ScreenPlan";

export default function DutyPage() {
  return (
    <ScreenPlan
      title="My duty"
      items={[
        "Your shifts and rooms",
        "Check in when you arrive",
        "Hand over with a note, once your replacement has checked in",
        "Offer a shift to a colleague, or accept one",
      ]}
    />
  );
}
