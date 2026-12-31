import { signingKey } from "@/lib/signing-key";
import { supabaseFor } from "@/lib/supabase";
import { signPass } from "@/modules/attendance/pass-token";

type BadgeRow = { id: string; full_name: string; team: string | null; room: string | null };

/** Signed passes for one room's printed badges. The database allows only admins. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const room = typeof body?.room === "string" ? body.room : null;
  const { data, error } = await supabaseFor(request).rpc("admin_badges", { room });
  if (error) {
    const status = error.code === "42501" ? 403 : 400;
    return Response.json({ error: "Badges could not be made" }, { status });
  }
  const key = await signingKey();
  const badges = await Promise.all(
    (data as BadgeRow[]).map(async (row) => ({ ...row, pass: await signPass(row.id, key) })),
  );
  return Response.json({ badges }, { headers: { "Cache-Control": "private, no-store" } });
}
