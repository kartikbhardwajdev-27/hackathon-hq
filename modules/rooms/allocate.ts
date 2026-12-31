// Room allotment: largest teams first, each into the fullest room it still fits.
// A team is never split. Teams that fit nowhere are reported, not dropped.

export type Team = { id: string; name: string; size: number; room_id: string | null };
export type Room = { id: string; name: string; building: string | null; capacity: number };
export type RoomPlan = {
  assignments: { team_id: string; room_id: string }[];
  unplaced: string[];
};

/**
 * With keepCurrent, teams stay where they are if they still fit, and only the
 * others are placed. Nobody has to move during the event.
 */
export function allocateRooms(teams: Team[], rooms: Room[], keepCurrent = true): RoomPlan {
  const free = new Map(rooms.map((room) => [room.id, room.capacity]));
  const plan: RoomPlan = { assignments: [], unplaced: [] };

  const place = (team: Team, roomId: string) => {
    free.set(roomId, (free.get(roomId) ?? 0) - team.size);
    plan.assignments.push({ team_id: team.id, room_id: roomId });
  };

  const largestFirst = [...teams].sort((a, b) => b.size - a.size || a.id.localeCompare(b.id));
  const waiting: Team[] = [];
  for (const team of largestFirst) {
    if (keepCurrent && team.room_id && (free.get(team.room_id) ?? 0) >= team.size) {
      place(team, team.room_id);
    } else {
      waiting.push(team);
    }
  }

  for (const team of waiting) {
    let best: string | undefined;
    let bestSeats = Number.POSITIVE_INFINITY;
    for (const [roomId, seats] of free) {
      if (seats >= team.size && seats < bestSeats) {
        best = roomId;
        bestSeats = seats;
      }
    }
    if (best) place(team, best);
    else plan.unplaced.push(team.id);
  }
  return plan;
}
