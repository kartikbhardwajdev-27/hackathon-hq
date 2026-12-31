"use client";

import { LogOut, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Loading } from "@/components/ui/load-state";
import { Notice } from "@/components/ui/panel";
import { activeItem, canOpen, homeFor, NAVIGATION, type NavItem } from "@/lib/navigation";
import { plural } from "@/lib/plural";
import { waitingScans } from "@/modules/attendance/scan-queue";
import { receivesAlerts, StaffAlerts } from "@/modules/duty/alerts";
import { EventBoard } from "@/modules/event/event-board";
import { RestAlerts } from "@/modules/participant/rest-alerts";
import { type Profile, signOut, useSession } from "@/modules/session/session";

// Five screens and the account button still fit on a 360 px phone.
const MAX_SCREENS = 5;

/** The frame around every signed-in screen: board, menu, alerts and content. */
export function AppShell({ children }: { children: ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const path = usePathname();
  const profile = session.status === "signed-in" ? session.profile : undefined;
  const allowed = profile ? canOpen(profile.role, path) : false;

  useEffect(() => {
    if (session.status === "signed-out") router.replace("/login");
    else if (profile && !allowed) router.replace(homeFor(profile.role));
  }, [session.status, profile, allowed, router]);

  if (session.status === "error") {
    return (
      <main className="mx-auto max-w-xl p-6">
        <Notice
          tone="late"
          title={session.message}
          action={
            <Button size="small" onClick={session.retry}>
              Try again
            </Button>
          }
        />
      </main>
    );
  }
  if (session.status !== "signed-in" || !profile || !allowed) {
    return (
      <main className="grid min-h-dvh place-items-center">
        <Loading label="Opening Hackathon HQ" />
      </main>
    );
  }

  const items = NAVIGATION[profile.role];
  const current = activeItem(items, path);
  const wide = profile.role === "admin";
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[15rem_1fr] lg:grid-rows-[auto_1fr]">
      <a
        href="#content"
        className="sr-only z-50 bg-marigold px-4 py-3 font-semibold text-[#172038] focus:not-sr-only focus:fixed"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-30 bg-board px-4 lg:static lg:col-span-2 lg:px-6 print:hidden">
        <div className="mx-auto max-w-[90rem]">
          <EventBoard />
        </div>
      </header>
      <SideMenu items={items} current={current} profile={profile} email={session.email} />
      <main
        id="content"
        className={cx(
          "mx-auto flex w-full flex-col gap-5 px-4 pt-5 pb-28 lg:px-8 lg:pt-7 lg:pb-12",
          wide ? "max-w-6xl" : "max-w-3xl",
        )}
      >
        <OfflineNotice />
        {receivesAlerts(profile) && <StaffAlerts />}
        {profile.role === "participant" && <RestAlerts />}
        {children}
      </main>
      <TabBar items={items} current={current} profile={profile} email={session.email} />
    </div>
  );
}

type MenuProps = { items: NavItem[]; current?: NavItem; profile: Profile; email: string };

function SideMenu({ items, current, profile, email }: MenuProps) {
  return (
    <aside className="hidden border-line border-r bg-surface lg:flex lg:flex-col lg:justify-between print:hidden">
      <nav aria-label="Main" className="sticky top-0 flex flex-col gap-1 p-3 pt-5">
        <MenuLinks items={items} current={current} />
        <div className="mt-4 border-line border-t pt-4">
          <Account profile={profile} email={email} />
        </div>
      </nav>
    </aside>
  );
}

function MenuLinks({ items, current }: Pick<MenuProps, "items" | "current">) {
  return items.map((item) => (
    <Link
      key={item.href}
      href={item.href}
      prefetch={false} // see docs/scaling.md: it would multiply our Vercel requests
      aria-current={item === current ? "page" : undefined}
      className={cx(
        "flex min-h-11 items-center gap-3 rounded-control px-3 font-semibold",
        item === current ? "bg-marigold text-[#172038]" : "hover:bg-sunk",
      )}
    >
      <item.icon className="size-5 shrink-0" aria-hidden />
      {item.label}
    </Link>
  ));
}

function TabBar({ items, current, profile, email }: MenuProps) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  // biome-ignore lint/correctness/useExhaustiveDependencies: closes the menu after each move
  useEffect(() => setOpen(false), [path]);

  const shown = items.slice(0, MAX_SCREENS);
  const more = items.length > MAX_SCREENS;
  const inMenu = current && !shown.includes(current);
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-line border-t bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
    >
      <ul className="mx-auto flex max-w-xl">
        {shown.map((item) => (
          <li key={item.href} className="flex-1">
            <Link
              href={item.href}
              prefetch={false}
              aria-current={item === current ? "page" : undefined}
              className={tabClass(item === current)}
            >
              <item.icon className="size-6" aria-hidden />
              {item.label}
            </Link>
          </li>
        ))}
        <li className="flex-1">
          <button type="button" onClick={() => setOpen(true)} className={tabClass(Boolean(inMenu))}>
            <Menu className="size-6" aria-hidden />
            {more ? "More" : "Account"}
          </button>
        </li>
      </ul>
      {open && (
        <Dialog title={more ? "Menu" : "Account"} onClose={() => setOpen(false)}>
          {more && (
            <div className="mb-4 flex flex-col gap-1 border-line border-b pb-4">
              <MenuLinks items={items.slice(shown.length)} current={current} />
            </div>
          )}
          <Account profile={profile} email={email} />
        </Dialog>
      )}
    </nav>
  );
}

const tabClass = (active: boolean) =>
  cx(
    "flex min-h-16 w-full flex-col items-center justify-center gap-0.5 border-t-4 font-semibold text-xs",
    active ? "border-t-marigold text-ink" : "border-t-transparent text-muted",
  );

function Account({ profile, email }: { profile: Profile; email: string }) {
  const [unsynced, setUnsynced] = useState(0);
  const [busy, setBusy] = useState(false);

  async function leave() {
    setBusy(true);
    await signOut();
  }
  async function askToLeave() {
    const waiting = await waitingScans(profile.id).catch(() => []);
    if (waiting.length > 0) setUnsynced(waiting.length);
    else await leave();
  }
  return (
    <div className="flex flex-col gap-3 px-3">
      <div className="min-w-0">
        <p className="truncate font-semibold">{profile.full_name}</p>
        <p className="truncate text-muted text-sm">{email}</p>
      </div>
      <Button icon={<LogOut className="size-4" />} size="small" busy={busy} onClick={askToLeave}>
        Sign out
      </Button>
      {unsynced > 0 && (
        <ConfirmDialog
          title="Some scans are not sent yet"
          confirmLabel="Sign out anyway"
          busy={busy}
          onConfirm={leave}
          onClose={() => setUnsynced(0)}
        >
          <p>
            {plural(unsynced, "scan is", "scans are")} saved only on this phone. Connect to the
            internet and open Scan to send them. If you sign out now, they stay here until you sign
            in again on this phone.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function subscribeToConnection(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}
export const useOnline = () =>
  useSyncExternalStore(
    subscribeToConnection,
    () => navigator.onLine,
    () => true,
  );

function OfflineNotice() {
  if (useOnline()) return null;
  return (
    <Notice tone="out" title="You are offline">
      You are seeing the last saved information. It updates by itself when you reconnect.
    </Notice>
  );
}
