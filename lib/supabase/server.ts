import { createClient } from "@supabase/supabase-js";

/** Acts as the calling user, so the database's access rules always apply. */
export function supabaseForRequest(request: Request) {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: request.headers.get("Authorization") ?? "" } },
    },
  );
}

/** 42501 is Postgres's "not allowed" code. */
export function errorResponse(error: { code?: string; message: string }) {
  return Response.json(
    { error: error.message },
    { status: error.code === "42501" ? 403 : 400 },
  );
}
