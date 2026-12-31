import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

export const isConfigured = Boolean(url && publishableKey);

let browserClient: SupabaseClient | undefined;

/** The signed-in person's connection. The database checks every request it makes. */
export function supabase(): SupabaseClient {
  browserClient ??= createClient(url, publishableKey, {
    auth: { flowType: "pkce", detectSessionInUrl: true },
  });
  return browserClient;
}

/** For API routes: acts as whoever sent the request, or as a visitor. */
export function supabaseFor(request?: Request): SupabaseClient {
  const authorization = request?.headers.get("Authorization");
  return createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: authorization ? { Authorization: authorization } : {} },
  });
}
