export type Feed = {
  announcements: { id: string; title: string; body: string; created_at: string }[];
  schedule: { id: string; title: string; kind: string; starts_at: string; ends_at: string }[];
  alarmed_teams: string[]; // team IDs only. A phone rings if its own team is listed.
  next_check_seconds: number; // admins can slow every phone down during the event
};

/** Checks the feed about once a minute, and only while the app is on screen. */
export function watchFeed(onFeed: (feed: Feed) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let seconds = 60;
  let stopped = false;
  let checking = false;

  async function check() {
    clearTimeout(timer);
    if (stopped || checking || document.hidden) return;
    checking = true;
    try {
      const response = await fetch("/api/feed");
      if (response.ok) {
        const feed = (await response.json()) as Feed;
        seconds = Math.max(15, feed.next_check_seconds);
        if (!stopped) onFeed(feed);
      }
    } catch {
      // Offline: keep showing the last feed and try again later.
    } finally {
      checking = false;
      // Random spread, so phones do not all ask at the same moment.
      if (!stopped) timer = setTimeout(check, seconds * 1000 * (0.8 + Math.random() * 0.4));
    }
  }

  document.addEventListener("visibilitychange", check);
  void check();
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", check);
  };
}
