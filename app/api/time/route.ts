export const dynamic = "force-dynamic";

/** Server time, so every phone's countdown agrees. */
export function GET() {
  return Response.json({ now: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}
