import type { ReactNode } from "react";
import { cx } from "./cx";

export type Tone = "neutral" | "ok" | "rest" | "out" | "late";

const TONES: Record<Tone, string> = {
  neutral: "bg-sunk text-ink",
  ok: "bg-ok-soft text-ok",
  rest: "bg-rest-soft text-rest",
  out: "bg-out-soft text-out",
  late: "bg-late-soft text-late",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cx(
        "tabular inline-flex items-center gap-1 whitespace-nowrap rounded-[4px] px-2 py-0.5 font-semibold text-sm",
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

/** A message that stays on the page, such as a warning or the result of a check. */
export function Notice({
  tone = "neutral",
  title,
  children,
  action,
}: {
  tone?: Tone;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      className={cx(
        "flex flex-wrap items-center justify-between gap-3 rounded-panel px-4 py-3",
        TONES[tone],
      )}
    >
      <div className="min-w-0">
        <p className="font-bold">{title}</p>
        {children && <div className="text-ink text-sm">{children}</div>}
      </div>
      {action}
    </div>
  );
}

export function Panel({
  title,
  action,
  children,
  flush = false,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  flush?: boolean;
}) {
  return (
    <section className="overflow-hidden rounded-panel border border-line bg-surface">
      {title && (
        <header className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-line border-b px-4 py-2">
          <h2 className="font-bold text-lg">{title}</h2>
          {action}
        </header>
      )}
      <div className={flush ? undefined : "p-4"}>{children}</div>
    </section>
  );
}

export function PageHeader({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-extrabold text-2xl tracking-tight sm:text-3xl">{title}</h1>
        {children && <p className="mt-1 max-w-prose text-muted">{children}</p>}
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </header>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 px-4 py-8">
      <div>
        <p className="font-bold">{title}</p>
        {children && <p className="max-w-prose text-muted">{children}</p>}
      </div>
      {action}
    </div>
  );
}
