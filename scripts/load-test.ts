// Copies event day against a TEST project that has been filled with "npm run demo".
//   npm run load-test -- --app https://your-test-app.vercel.app
// Options: --people 1500  --open-seconds 60  --minutes 2

import { parseArgs } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { connect, demoEmail, must, refuseRealData, setting, signIn } from "./demo-project.ts";

const { values } = parseArgs({
  options: {
    app: { type: "string", default: "http://localhost:3000" },
    people: { type: "string", default: "1500" },
    "open-seconds": { type: "string", default: "60" },
    minutes: { type: "string", default: "2" },
  },
});
const APP = values.app.replace(/\/$/, "");
const PEOPLE = Number(values.people);
const OPEN_SECONDS = Number(values["open-seconds"]);
const MINUTES = Number(values.minutes);
if (![PEOPLE, OPEN_SECONDS, MINUTES].every((value) => value > 0)) {
  console.error("The options must be numbers above 0.");
  process.exit(1);
}

const MAX_ERROR_RATE = 0.01;
const MAX_P95 = 800; // ms
const LOGINS = 20;
const COORDINATORS = 38;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class Recorder {
  private times = new Map<string, number[]>();
  private errors = new Map<string, Map<string, number>>();

  async run(name: string, action: () => Promise<string | undefined>) {
    const started = performance.now();
    const problem = await action().catch((error: Error) => error.message);
    const list = this.times.get(name) ?? [];
    list.push(performance.now() - started);
    this.times.set(name, list);
    if (problem) {
      const reasons = this.errors.get(name) ?? new Map<string, number>();
      reasons.set(problem, (reasons.get(problem) ?? 0) + 1);
      this.errors.set(name, reasons);
    }
  }

  /** Prints the table and returns whether every action met the target. */
  report(title: string): boolean {
    let passed = true;
    const rows = [...this.times].map(([action, list]) => {
      const sorted = list.toSorted((a, b) => a - b);
      const at = (share: number) =>
        Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]);
      const failed = [...(this.errors.get(action)?.values() ?? [])].reduce((a, b) => a + b, 0);
      const ok = failed / list.length <= MAX_ERROR_RATE && at(0.95) <= MAX_P95;
      passed &&= ok;
      return {
        action,
        requests: list.length,
        failed,
        "typical ms": at(0.5),
        "95% under ms": at(0.95),
        "slowest ms": at(1),
        result: ok ? "pass" : "FAIL",
      };
    });
    console.log(`\n${title}`);
    console.table(rows);
    for (const [action, reasons] of this.errors) {
      for (const [reason, count] of reasons) console.log(`  ${action}: ${count} x ${reason}`);
    }
    return passed;
  }
}

async function get(path: string): Promise<string | undefined> {
  const response = await fetch(APP + path);
  await response.arrayBuffer();
  return response.ok ? undefined : `HTTP ${response.status}`;
}
async function call(client: SupabaseClient, name: string, args?: object) {
  const { error } = await client.rpc(name, args);
  return error ? error.message : undefined;
}

/** Starts actions at an even pace, without waiting for the earlier ones to finish. */
async function atEvenPace(
  total: number,
  seconds: number,
  action: (index: number) => Promise<void>,
) {
  const running: Promise<void>[] = [];
  const started = Date.now();
  for (let i = 0; i < total; i++) {
    const due = started + (i / total) * seconds * 1000;
    if (due > Date.now()) await wait(due - Date.now());
    running.push(action(i));
  }
  await Promise.all(running);
}

const full = connect(setting("SUPABASE_SECRET_KEY"));
await refuseRealData(full);
console.log(`Testing ${APP} with ${PEOPLE} people`);
const problem = await get("/api/feed").catch((error: Error) => error.message);
if (problem) {
  console.error(`The app did not answer at ${APP}: ${problem}`);
  process.exit(1);
}

// A few logins stand in for everyone, because Supabase limits sign-ins per network.
const participants: SupabaseClient[] = [];
for (let i = 1; i <= LOGINS; i++) participants.push(await signIn(demoEmail(`p${i}`)));
const admin = await signIn(demoEmail("admin1"));

const now = new Date().toISOString();
const shifts = must(
  await full
    .from("duty_shifts")
    .select("user_id, room_id, checkpoint_id")
    .lte("starts_at", now)
    .gt("ends_at", now)
    .not("checked_in_at", "is", null),
  "Read duties",
);
const rooms = shifts.flatMap((shift) => (shift.room_id ? [shift.room_id] : []));
const { data: gate } = await full
  .from("checkpoints")
  .select("id")
  .eq("name", "Main gate")
  .maybeSingle();
const people = must(await full.from("participants").select("id").limit(1000), "Read participants");
if (!gate || !rooms.length || !people.length) {
  console.error('No demo event is in progress. Run "npm run demo:clear" and "npm run demo" first.');
  process.exit(1);
}

// ---------- 1. An announcement makes everyone open the app ----------
const opening = new Recorder();
console.log(`\n1. ${PEOPLE} people open the app within ${OPEN_SECONDS} seconds`);
await atEvenPace(PEOPLE, OPEN_SECONDS, async (i) => {
  await Promise.all([
    opening.run("Open the app", () => get("/now")),
    opening.run("Read the shared feed", () => get("/api/feed")),
    opening.run("Load my team, room and rest", () => call(participants[i % LOGINS], "my_home")),
  ]);
});
const openingPassed = opening.report("Everyone opens the app");

// ---------- 2. Normal event hours, with a queue at the gate ----------
const running = new Recorder();
const seconds = MINUTES * 60;
console.log(`\n2. ${MINUTES} minutes of the event: 10 scanners, ${rooms.length} rooms, 2 admins`);
await Promise.all([
  // One in five phones is on screen, and each checks every 90 seconds.
  atEvenPace(Math.ceil((PEOPLE / 5) * (seconds / 90)), seconds, () =>
    running.run("Read the shared feed", () => get("/api/feed")),
  ),
  // 10 scanners, one person every 6 seconds each.
  atEvenPace(Math.ceil((seconds / 6) * 10), seconds, (i) =>
    running.run("Scan a pass", () =>
      call(admin, "record_scans", {
        batch: [
          {
            id: crypto.randomUUID(),
            participant_id: people[i % people.length].id,
            checkpoint_id: gate.id,
            direction: i % 2 ? "out" : "in",
            scanned_at: new Date().toISOString(),
          },
        ],
      }),
    ),
  ),
  atEvenPace(Math.ceil((seconds / 20) * COORDINATORS), seconds, (i) =>
    running.run("Refresh a room", () =>
      call(admin, "room_board", { room: rooms[i % rooms.length] }),
    ),
  ),
  atEvenPace(Math.ceil((seconds / 20) * 2), seconds, () =>
    running.run("Refresh the overview", () => call(admin, "admin_overview")),
  ),
]);
const runningPassed = running.report("Event hours");

const passed = openingPassed && runningPassed;
console.log(
  passed
    ? `\nPASSED: under ${MAX_ERROR_RATE * 100}% errors, and 95% of requests under ${MAX_P95} ms.`
    : `\nFAILED: the target is under ${MAX_ERROR_RATE * 100}% errors, and 95% of requests under ${MAX_P95} ms.`,
);
process.exit(passed ? 0 : 1);
