import { errorResponse, supabaseForRequest } from "@/lib/supabase/server";
import { buildRota } from "@/modules/duty/rota";

/** Creates the first rota for the whole event. Later changes are edits or swaps. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const shiftHours = Number(body?.shiftHours ?? 4);
  const breakHours = Number(body?.breakHours ?? 4);
  if (!(shiftHours >= 1 && shiftHours <= 12) || !(breakHours >= 0 && breakHours <= 24)) {
    return Response.json({ error: "Shift must be 1 to 12 hours, break 0 to 24" }, { status: 400 });
  }

  const supabase = supabaseForRequest(request);
  const [admin, event, people, rooms, existing] = await Promise.all([
    supabase.rpc("is_admin"),
    supabase.from("event_settings").select("starts_at, ends_at").maybeSingle(),
    supabase.from("profiles").select("id").eq("role", "coordinator"),
    supabase.from("rooms").select("id").eq("is_active", true),
    supabase.from("duty_shifts").select("id").not("room_id", "is", null).limit(1),
  ]);
  const failed = admin.error ?? event.error ?? people.error ?? rooms.error ?? existing.error;
  if (failed) return errorResponse(failed);
  if (!admin.data) return Response.json({ error: "Admins only" }, { status: 403 });
  if (!event.data) return Response.json({ error: "Set the event times first" }, { status: 409 });
  if (existing.data?.length) {
    return Response.json({ error: "A rota already exists" }, { status: 409 });
  }

  const rota = buildRota({
    people: people.data!.map((p) => p.id),
    rooms: rooms.data!.map((r) => r.id),
    startsAt: event.data.starts_at,
    endsAt: event.data.ends_at,
    shiftHours,
    breakHours,
  });
  if (rota.uncovered.length > 0) {
    return Response.json(
      { error: "Not enough coordinators", uncovered: rota.uncovered },
      { status: 409 },
    );
  }
  const { error } = await supabase.from("duty_shifts").insert(rota.shifts);
  return error
    ? errorResponse(error)
    : Response.json({ created: rota.shifts.length }, { status: 201 });
}
