import { errorResponse, supabaseForRequest } from "@/lib/supabase/server";

/** Saves an announcement. A database trigger then pushes it to every open app. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const text = typeof body?.body === "string" ? body.body.trim() : "";
  if (!title || !text) {
    return Response.json({ error: "Title and body are required" }, { status: 400 });
  }
  const { data, error } = await supabaseForRequest(request)
    .from("announcements")
    .insert({ title, body: text })
    .select("id, created_at")
    .single();
  return error ? errorResponse(error) : Response.json(data, { status: 201 });
}
