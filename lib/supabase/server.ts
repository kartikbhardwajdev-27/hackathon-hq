import { createClient } from "@supabase/supabase-js";

/** Acts as the calling user, or as a visitor, so the database's access rules always apply. */
export function supabaseForRequest(request?: Request) {
  const authorization = request?.headers.get("Authorization");
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: authorization ? { Authorization: authorization } : {} },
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
