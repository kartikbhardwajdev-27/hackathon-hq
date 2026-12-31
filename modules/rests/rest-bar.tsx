import { cx } from "@/components/ui/cx";
import { percentBetween } from "@/modules/event/phase";

/** How much of a rest is used. It turns red when the time is over. */
export function RestBar({ from, to, now }: { from: string; to: string; now: number }) {
  const percent = percentBetween(now, from, to);
  return (
    <div className="h-2 overflow-hidden rounded-[3px] bg-sunk" aria-hidden>
      <div
        className={cx("h-full", percent >= 100 ? "bg-late" : "bg-rest")}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
