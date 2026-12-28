// Room allotment: largest teams first, each into the fullest room it still fits.
// A team is never split. Teams that fit nowhere are reported, not dropped.

export type Team = { id: string; size: number };
export type Room = { id: string; capacity: number };
export type RoomPlan = {
  assignments: { team_id: string; room_id: string }[];
  unplaced: string[];
};

export function allocateRooms(teams: Team[], rooms: Room[]): RoomPlan {
  const free = new Map(rooms.map((room) => [room.id, room.capacity]));
  const plan: RoomPlan = { assignments: [], unplaced: [] };

  const largestFirst = [...teams].sort(
    (a, b) => b.size - a.size || a.id.localeCompare(b.id),
  );

  for (const team of largestFirst) {
    let best: string | null = null;
    for (const [roomId, seats] of free) {
      if (seats >= team.size && (best === null || seats < free.get(best)!)) {
        best = roomId;
      }
    }
    if (best === null) {
      plan.unplaced.push(team.id);
      continue;
    }
    free.set(best, free.get(best)! - team.size);
    plan.assignments.push({ team_id: team.id, room_id: best });
  }
  return plan;
}
