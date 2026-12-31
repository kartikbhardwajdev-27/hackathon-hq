// Shared by the demo and load-test scripts.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const DEMO_DOMAIN = "demo.test";
export const demoEmail = (name: string) => `${name}@${DEMO_DOMAIN}`;

export function setting(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`${name} is missing in .env.local. See docs/load-testing.md.`);
    process.exit(1);
  }
  return value;
}

export function connect(key: string): SupabaseClient {
  return createClient(setting("NEXT_PUBLIC_SUPABASE_URL"), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Stops the script if a step failed, so nothing continues on half-made data. */
export function must<R extends { data: unknown; error: { message: string } | null }>(
  result: R,
  step: string,
): NonNullable<Extract<R, { error: null }>["data"]> {
  if (result.error) {
    console.error(`${step} failed: ${result.error.message}`);
    process.exit(1);
  }
  return result.data as NonNullable<Extract<R, { error: null }>["data"]>;
}

/** Real registrations must never be mixed with, or deleted as, demo data. */
export async function refuseRealData(full: SupabaseClient) {
  for (const table of ["participants", "staff"]) {
    const { count, error } = await full
      .from(table)
      .select("*", { count: "exact", head: true })
      .not("email", "like", `%@${DEMO_DOMAIN}`);
    if (error) {
      console.error(`Could not check the project: ${error.message}`);
      process.exit(1);
    }
    if (count) {
      console.error(
        `Stopped: this project has ${count} real people in "${table}". Use a separate test project.`,
      );
      process.exit(1);
    }
  }
}

export async function signIn(email: string): Promise<SupabaseClient> {
  const client = connect(setting("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"));
  const { error } = await client.auth.signInWithPassword({
    email,
    password: setting("DEMO_PASSWORD"),
  });
  if (error) {
    console.error(`Could not sign in as ${email}: ${error.message}`);
    process.exit(1);
  }
  return client;
}
