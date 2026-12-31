import {
  BedDouble,
  CalendarClock,
  ClipboardList,
  DoorOpen,
  Gavel,
  House,
  LayoutDashboard,
  LifeBuoy,
  type LucideIcon,
  Megaphone,
  QrCode,
  ScanLine,
  Settings,
  UserRound,
  UsersRound,
} from "lucide-react";
import type { Role } from "@/modules/session/session";

export type NavItem = { href: string; label: string; icon: LucideIcon };

const NOW: NavItem = { href: "/now", label: "Now", icon: House };
const DUTY: NavItem = { href: "/duty", label: "Duty", icon: ClipboardList };

/** The first item is where each role lands after signing in. */
export const NAVIGATION: Record<Role, NavItem[]> = {
  participant: [
    NOW,
    { href: "/pass", label: "Pass", icon: QrCode },
    { href: "/team", label: "Team", icon: UsersRound },
    { href: "/rest", label: "Rest", icon: BedDouble },
    { href: "/help", label: "Help", icon: LifeBuoy },
  ],
  volunteer: [{ href: "/scan", label: "Scan", icon: ScanLine }, DUTY, NOW],
  coordinator: [{ href: "/room", label: "My room", icon: DoorOpen }, DUTY, NOW],
  judge: [{ href: "/judging", label: "Judging", icon: Gavel }, NOW],
  admin: [
    { href: "/admin", label: "Overview", icon: LayoutDashboard },
    { href: "/admin/people", label: "People", icon: UserRound },
    { href: "/admin/rooms", label: "Rooms", icon: DoorOpen },
    { href: "/admin/duty", label: "Duty", icon: ClipboardList },
    { href: "/admin/help-desk", label: "Help desk", icon: LifeBuoy },
    { href: "/admin/announcements", label: "Announcements", icon: Megaphone },
    { href: "/admin/schedule", label: "Schedule", icon: CalendarClock },
    { href: "/admin/judging", label: "Judging", icon: Gavel },
    { href: "/scan", label: "Scan", icon: ScanLine },
    { href: "/admin/settings", label: "Settings", icon: Settings },
  ],
};

export const homeFor = (role: Role) => NAVIGATION[role][0].href;

/**
 * Whether a role's app includes this screen. This only keeps the app tidy: the
 * database decides what each person can really see.
 */
export function canOpen(role: Role, path: string): boolean {
  if (role === "admin" && (path === "/room" || path.startsWith("/admin"))) return true;
  return NAVIGATION[role].some((item) => item.href === path);
}

/** The menu item that matches a path, preferring the most specific one. */
export function activeItem(items: NavItem[], path: string): NavItem | undefined {
  return items
    .filter((item) => path === item.href || path.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
}
