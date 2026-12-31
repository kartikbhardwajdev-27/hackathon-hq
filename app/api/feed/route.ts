import { supabaseFor } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/**
 * One public feed for all 1500+ phones: event times, schedule, announcements and
 * team alarms. Vercel's CDN keeps each copy for 30 seconds, so Supabase is asked
 * about twice a minute however many phones are open. It must never hold personal
 * data.
 */
export async function GET() {
  const { data, error } = await supabaseFor().rpc("public_feed");
  if (error) {
    console.error("public_feed failed", error);
    return Response.json(
      { error: "Feed unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  return Response.json(data, {
    headers: { "Cache-Control": "public, max-age=0, s-maxage=30, stale-while-revalidate=30" },
  });
}
