import { ScreenPlan } from "@/components/ScreenPlan";

export default function RoomPage() {
  return (
    <ScreenPlan
      title="My room"
      items={[
        "Teams and people in the room you are on duty in",
        "Start and end a rest, with a 2-hour countdown for each person",
        "Overdue rests in red, with a button that alarms the team",
        "Who is outside, and for how long",
        "Help tickets and emergencies from this room",
      ]}
    />
  );
}
