"use client";

import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Loaded } from "@/components/ui/load-state";
import { EmptyState, PageHeader, Panel } from "@/components/ui/panel";
import { formatAgo, useNow } from "@/lib/time";
import { type Announcement, useFeed } from "@/modules/event/feed";
import { ScheduleList } from "@/modules/event/schedule-list";
import type { Home } from "@/modules/participant/home";
import { Registered } from "@/modules/participant/registered";
import { useProfile } from "@/modules/session/session";

export default function NowPage() {
  const profile = useProfile();
  const feed = useFeed();
  const now = useNow();
  return (
    <>
      <PageHeader title={`Hello, ${profile.full_name.split(" ")[0]}`} />
      {profile.role === "participant" && (
        <Registered>{(home) => <WhereToBe home={home} />}</Registered>
      )}
      <Loaded query={feed}>
        {(data) => (
          <>
            {data.announcements.length > 0 && (
              <Announcements items={data.announcements} now={now} />
            )}
            <Panel title="Schedule" flush>
              {data.schedule.length ? (
                <ScheduleList items={data.schedule} now={now} />
              ) : (
                <EmptyState title="The schedule is not published yet">
                  It will appear here as soon as the organisers add it.
                </EmptyState>
              )}
            </Panel>
          </>
        )}
      </Loaded>
    </>
  );
}

function WhereToBe({ home }: { home: Home }) {
  return (
    <section className="grid gap-4 rounded-panel border border-line bg-surface p-4 sm:grid-cols-[1fr_auto] sm:items-center">
      <div>
        <p className="text-muted">Your room</p>
        <p className="font-extrabold text-3xl leading-tight">
          {home.room?.name ?? "Not allotted yet"}
        </p>
        <p className="text-muted">
          {[home.room?.building, home.team?.name].filter(Boolean).join(", ") ||
            "You are not in a team yet. Ask at the registration desk."}
        </p>
      </div>
      <Link prefetch={false} href="/pass" className={buttonClass("primary", "large")}>
        Show my pass
      </Link>
    </section>
  );
}

function Announcements({ items, now }: { items: Announcement[]; now: number }) {
  return (
    <Panel title="Announcements" flush>
      <ul className="divide-y divide-line">
        {items.slice(0, 5).map((item) => (
          <Item key={item.id} item={item} now={now} />
        ))}
      </ul>
      {items.length > 5 && (
        <details className="border-line border-t">
          <summary className="cursor-pointer px-4 py-3 font-semibold">
            Older announcements ({items.length - 5})
          </summary>
          <ul className="divide-y divide-line border-line border-t">
            {items.slice(5).map((item) => (
              <Item key={item.id} item={item} now={now} />
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}

function Item({ item, now }: { item: Announcement; now: number }) {
  return (
    <li className="px-4 py-3">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="font-bold">{item.title}</h3>
        {now > 0 && (
          <p className="shrink-0 text-muted text-sm">
            {formatAgo(now - Date.parse(item.created_at))}
          </p>
        )}
      </div>
      <p className="whitespace-pre-line break-words">{item.body}</p>
    </li>
  );
}
