import { errorResponse, supabaseForRequest } from "@/lib/supabase/server";

/** Receives a batch of scans from a volunteer's device. Safe to retry. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!Array.isArray(body?.scans) || body.scans.length > 100) {
    return Response.json({ error: "Send 1 to 100 scans" }, { status: 400 });
  }
  const { data, error } = await supabaseForRequest(request).rpc("record_scans", {
    batch: body.scans,
  });
  return error ? errorResponse(error) : Response.json({ results: data });
}
