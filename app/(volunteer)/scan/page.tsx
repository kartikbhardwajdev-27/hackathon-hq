import { ScreenPlan } from "@/components/ScreenPlan";

export default function ScanPage() {
  return (
    <ScreenPlan
      title="Scanner"
      items={[
        "Choose a checkpoint: gate, room or meal",
        "Scan in or out, with or without internet",
        "Number of scans waiting to sync",
        "Search by name when a phone is dead",
      ]}
    />
  );
}
