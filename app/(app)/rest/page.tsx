"use client";

import { Notice, PageHeader, Panel } from "@/components/ui/panel";
import {
  formatClock,
  formatDayTime,
  formatDuration,
  formatRange,
  MINUTE,
  useNow,
} from "@/lib/time";
import type { Home } from "@/modules/participant/home";
import { Registered } from "@/modules/participant/registered";
import { RestBar } from "@/modules/rests/rest-bar";

export default function RestPage() {
  return <Registered live>{(home) => <RestView home={home} />}</Registered>;
}

function RestView({ home }: { home: Home }) {
  const now = useNow();
  const { rest, rest_rules: rules } = home;
  return (
    <>
      <PageHeader title="Rest">
        {rules
          ? `You can rest for up to ${formatDuration(rules.max_rest_minutes * MINUTE)} at a time, then wait ${formatDuration(rules.rest_gap_minutes * MINUTE)} before the next rest.`
          : undefined}
      </PageHeader>
      {rest.current ? (
        <Current current={rest.current} now={now} />
      ) : (
        <Availability rest={rest} now={now} />
      )}
      {rest.history.length > 0 && (
        <Panel title="Earlier rests" flush>
          <ul className="divide-y divide-line">
            {rest.history.map((item) => (
              <li key={item.started_at} className="tabular flex justify-between gap-4 px-4 py-3">
                <span>{formatRange(item.started_at, item.ended_at)}</span>
                <span className="text-muted">
                  {formatDuration(Date.parse(item.ended_at) - Date.parse(item.started_at))}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

function Current({ current, now }: { current: NonNullable<Home["rest"]["current"]>; now: number }) {
  if (!now) return null;
  const left = Date.parse(current.due_at) - now;
  return (
    <Panel>
      <p className="text-muted">{left > 0 ? "Rest time left" : "Over the limit by"}</p>
      <p
        className={`figures font-extrabold text-6xl leading-tight ${left > 0 ? "text-rest" : "text-late"}`}
      >
        {formatClock(Math.abs(left))}
      </p>
      <RestBar from={current.started_at} to={current.due_at} now={now} />
      <p className="mt-3">
        {left > 0
          ? "Keep this screen open. Your phone warns you 15 minutes before the end and rings when time is up."
          : "Return to your team now and tell your room coordinator."}
      </p>
    </Panel>
  );
}

function Availability({ rest, now }: { rest: Home["rest"]; now: number }) {
  const waiting = rest.allowed_at && now < Date.parse(rest.allowed_at);
  if (waiting && rest.allowed_at) {
    return (
      <Notice title={`You can rest from ${formatDayTime(rest.allowed_at)}`}>
        If you feel unwell, tell your room coordinator now. They can start a rest at any time.
      </Notice>
    );
  }
  // The waiting time may have passed since this was loaded.
  const blocked = rest.allowed_at ? null : rest.blocked;
  return blocked ? (
    <Notice tone="out" title={blocked}>
      Ask your room coordinator if you need to rest.
    </Notice>
  ) : (
    <Notice tone="ok" title="You can rest now">
      Go to your room coordinator. They start the timer for you.
    </Notice>
  );
}
