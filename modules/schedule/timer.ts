// Timers run on each phone. The server only provides the correct time once,
// so 1500 countdowns cost the server nothing.

/** How far this phone's clock is from the server, in ms. */
export async function getClockOffset(): Promise<number> {
  const sentAt = Date.now();
  const response = await fetch("/api/time", { cache: "no-store" });
  const { now } = (await response.json()) as { now: number };
  const receivedAt = Date.now();
  return now - (sentAt + receivedAt) / 2;
}

export function timeLeft(endsAt: string, offset: number, deviceNow = Date.now()): number {
  return Math.max(0, new Date(endsAt).getTime() - (deviceNow + offset));
}

export function formatTimeLeft(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const parts = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  return parts.map((part) => String(part).padStart(2, "0")).join(":");
}
