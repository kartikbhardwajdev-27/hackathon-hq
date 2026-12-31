"use client";

import { useSyncExternalStore } from "react";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

// Every phone corrects its clock against the server once, then counts by itself.
let clockOffset = 0;

export async function syncClock(): Promise<void> {
  try {
    const sentAt = Date.now();
    const response = await fetch("/api/time", { cache: "no-store" });
    if (!response.ok) return;
    const { now } = (await response.json()) as { now: number };
    clockOffset = now - (sentAt + Date.now()) / 2;
  } catch {
    // Offline: the phone's own clock is close enough.
  }
}

export const serverNow = () => Date.now() + clockOffset;

function subscribe(onTick: () => void) {
  const timer = setInterval(onTick, 1000);
  return () => clearInterval(timer);
}
const currentSecond = () => Math.floor(serverNow() / 1000) * 1000;
const beforeHydration = () => 0;

/** The server's time, updated every second. It is 0 until the page is ready. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, currentSecond, beforeHydration);
}

const pad = (value: number) => String(value).padStart(2, "0");

/** 13:05:09, for countdowns. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
}

/** "1h 45m" or "12 min". */
export function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / MINUTE));
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)}h ${rest}m` : `${Math.floor(minutes / 60)}h`;
}

/** "Just now" or "12 min ago". */
export const formatAgo = (ms: number) => (ms < MINUTE ? "just now" : `${formatDuration(ms)} ago`);

const timeFormat = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
});

type Moment = string | number;
export const formatTime = (at: Moment) => timeFormat.format(new Date(at));
export const formatDay = (at: Moment) => dayFormat.format(new Date(at));
export const formatDayTime = (at: Moment) => `${formatDay(at)}, ${formatTime(at)}`;
export const formatRange = (from: Moment, to: Moment) => `${formatTime(from)} to ${formatTime(to)}`;

/** For <input type="datetime-local">, in the person's own time zone. */
export function toLocalInput(at: Moment): string {
  const date = new Date(at);
  return new Date(date.getTime() - date.getTimezoneOffset() * MINUTE).toISOString().slice(0, 16);
}
export const fromLocalInput = (value: string) => new Date(value).toISOString();
