import { errorResponse, supabaseForRequest } from "@/lib/supabase/server";
import { allocateRooms } from "@/modules/rooms/allocate";

/** Builds a room plan from current teams and rooms, then saves it in one step. */
export async function POST(request: Request) {
  const supabase = supabaseForRequest(request);
  // 1000 rows is Supabase's default page size: enough for about 375 teams of 4.
  const [teams, rooms] = await Promise.all([
    supabase.from("teams").select("id, participants(count)"),
    supabase.from("rooms").select("id, capacity").eq("is_active", true),
  ]);
  if (teams.error) return errorResponse(teams.error);
  if (rooms.error) return errorResponse(rooms.error);

  const plan = allocateRooms(
    teams.data
      .map((team) => ({ id: team.id as string, size: team.participants[0]?.count ?? 0 }))
      .filter((team) => team.size > 0),
    rooms.data,
  );
  if (plan.unplaced.length > 0) {
    return Response.json(
      { error: "Not enough space", unplaced: plan.unplaced },
      { status: 409 },
    );
  }

  const { data, error } = await supabase.rpc("apply_room_plan", { plan: plan.assignments });
  return error ? errorResponse(error) : Response.json({ allotted: data });
}
