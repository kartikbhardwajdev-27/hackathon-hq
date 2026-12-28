// Builds a fair duty rota: least-worked person first, a guaranteed break between
// shifts, and a different room each time where possible. Slots nobody can cover
// are reported instead of being hidden.

export type Shift = { user_id: string; room_id: string; starts_at: string; ends_at: string };
export type Rota = { shifts: Shift[]; uncovered: Omit<Shift, "user_id">[] };

const HOUR = 3_600_000;

export function buildRota(options: {
  people: string[];
  rooms: string[];
  startsAt: string;
  endsAt: string;
  shiftHours: number;
  breakHours: number;
}): Rota {
  const { rooms, shiftHours, breakHours } = options;
  if (!(shiftHours > 0) || !(breakHours >= 0)) throw new Error("Invalid shift or break length");

  const end = Date.parse(options.endsAt);
  const people = options.people.map((id) => ({
    id,
    worked: 0,
    freeFrom: -Infinity,
    rooms: new Map<string, number>(),
  }));
  const rota: Rota = { shifts: [], uncovered: [] };

  for (let start = Date.parse(options.startsAt); start < end; start += shiftHours * HOUR) {
    const stop = Math.min(start + shiftHours * HOUR, end);
    for (const room_id of rooms) {
      const slot = {
        room_id,
        starts_at: new Date(start).toISOString(),
        ends_at: new Date(stop).toISOString(),
      };
      const [person] = people
        .filter((p) => p.freeFrom <= start)
        .sort(
          (a, b) =>
            a.worked - b.worked ||
            (a.rooms.get(room_id) ?? 0) - (b.rooms.get(room_id) ?? 0) ||
            a.freeFrom - b.freeFrom,
        );
      if (!person) {
        rota.uncovered.push(slot);
        continue;
      }
      person.worked += stop - start;
      person.freeFrom = stop + breakHours * HOUR;
      person.rooms.set(room_id, (person.rooms.get(room_id) ?? 0) + 1);
      rota.shifts.push({ user_id: person.id, ...slot });
    }
  }
  return rota;
}
