// Builds a fair duty rota: least-worked person first, a guaranteed break between
// shifts, and a different post each time where possible. Slots nobody can cover
// are reported instead of being hidden.

const HOUR = 3_600_000;

export type Shift = { user_id: string; post_id: string; starts_at: string; ends_at: string };
export type Rota = { shifts: Shift[]; uncovered: Omit<Shift, "user_id">[] };

type RotaOptions = {
  people: string[];
  posts: string[]; // rooms or checkpoints
  startsAt: string;
  endsAt: string;
  shiftHours: number;
  breakHours: number;
  /** Shifts that have already started. They stay, and count as work done. */
  started?: Shift[];
  /** Nothing is planned before this moment. */
  now?: number;
};

export function buildRota(options: RotaOptions): Rota {
  const { posts, shiftHours, breakHours, started = [], now = 0 } = options;
  if (!(shiftHours >= 1) || !(breakHours >= 0)) throw new Error("Invalid shift or break length");

  const end = Date.parse(options.endsAt);
  const people = options.people.map((id) => ({
    id,
    worked: 0,
    freeFrom: Number.NEGATIVE_INFINITY,
    posts: new Map<string, number>(),
  }));
  type Person = (typeof people)[number];

  const addWork = (person: Person, post: string, from: number, to: number) => {
    person.worked += to - from;
    person.freeFrom = Math.max(person.freeFrom, to + breakHours * HOUR);
    person.posts.set(post, (person.posts.get(post) ?? 0) + 1);
  };
  const coveredUntil = new Map<string, number>();
  for (const shift of started) {
    const [from, to] = [Date.parse(shift.starts_at), Date.parse(shift.ends_at)];
    const person = people.find(({ id }) => id === shift.user_id);
    if (person) addWork(person, shift.post_id, from, to);
    coveredUntil.set(shift.post_id, Math.max(coveredUntil.get(shift.post_id) ?? 0, to));
  }

  const rota: Rota = { shifts: [], uncovered: [] };
  for (let slot = Date.parse(options.startsAt); slot < end; slot += shiftHours * HOUR) {
    const stop = Math.min(slot + shiftHours * HOUR, end);
    if (stop <= now) continue;
    for (const post_id of posts) {
      const start = Math.max(slot, coveredUntil.get(post_id) ?? 0);
      if (start >= stop) continue;
      const times = {
        post_id,
        starts_at: new Date(start).toISOString(),
        ends_at: new Date(stop).toISOString(),
      };
      const [person] = people
        .filter((candidate) => candidate.freeFrom <= start)
        .sort(
          (a, b) =>
            a.worked - b.worked ||
            (a.posts.get(post_id) ?? 0) - (b.posts.get(post_id) ?? 0) ||
            a.freeFrom - b.freeFrom,
        );
      if (!person) {
        rota.uncovered.push(times);
        continue;
      }
      addWork(person, post_id, start, stop);
      rota.shifts.push({ user_id: person.id, ...times });
    }
  }
  return rota;
}
