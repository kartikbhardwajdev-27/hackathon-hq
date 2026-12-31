import { signingKey } from "@/lib/signing-key";
import { supabaseFor } from "@/lib/supabase";
import { signPass } from "@/modules/attendance/pass-token";

/** Signs the pass of the participant who is asking, and nobody else's. */
export async function GET(request: Request) {
  // A person can read only their own row, so this returns one row or none.
  const { data, error } = await supabaseFor(request).from("participants").select("id").limit(2);
  if (error) return Response.json({ error: "Sign in again" }, { status: 401 });
  if (data.length !== 1) return Response.json({ error: "Not registered" }, { status: 404 });
  return Response.json(
    { pass: await signPass(data[0].id, await signingKey()) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
