import { cx } from "@/components/ui/cx";
import { Badge, type Tone } from "@/components/ui/panel";
import { formatDay, formatRange } from "@/lib/time";
import type { ScheduleItem, ScheduleKind } from "./feed";

export const KIND_LABEL: Record<ScheduleKind, string> = {
  ceremony: "Ceremony",
  hacking: "Hacking",
  break: "Break",
  meal: "Meal",
  judging: "Judging",
};
export const KIND_TONE: Record<ScheduleKind, Tone> = {
  ceremony: "neutral",
  hacking: "neutral",
  break: "rest",
  meal: "ok",
  judging: "out",
};

export function ScheduleList({
  items,
  now,
  onSelect,
}: {
  items: ScheduleItem[];
  now: number;
  onSelect?: (item: ScheduleItem) => void;
}) {
  return (
    <ol className="divide-y divide-line">
      {items.map((item, index) => {
        const current = Date.parse(item.starts_at) <= now && now < Date.parse(item.ends_at);
        const over = now >= Date.parse(item.ends_at);
        const day = formatDay(item.starts_at);
        const newDay = index === 0 || formatDay(items[index - 1].starts_at) !== day;
        const row = (
          <span
            className={cx(
              "grid w-full grid-cols-[1fr_auto] items-center gap-x-4 border-l-[6px] px-4 py-3 text-left",
              current ? "border-l-marigold bg-marigold/10" : "border-l-transparent",
              over && "text-muted",
            )}
          >
            <span className="min-w-0">
              <span className="block font-semibold">{item.title}</span>
              <span className="tabular block text-muted text-sm">
                {formatRange(item.starts_at, item.ends_at)}
                {item.location && `, ${item.location}`}
              </span>
            </span>
            <span className="flex items-center gap-2">
              {current && <strong className="text-sm">Now</strong>}
              <Badge tone={KIND_TONE[item.kind]}>{KIND_LABEL[item.kind]}</Badge>
            </span>
          </span>
        );
        return (
          <li key={item.id} aria-current={current || undefined}>
            {newDay && <p className="bg-sunk px-4 py-1.5 font-semibold text-sm">{day}</p>}
            {onSelect ? (
              <button type="button" className="w-full hover:bg-sunk" onClick={() => onSelect(item)}>
                {row}
              </button>
            ) : (
              row
            )}
          </li>
        );
      })}
    </ol>
  );
}
