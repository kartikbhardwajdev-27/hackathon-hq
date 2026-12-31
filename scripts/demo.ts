// Fills a TEST project with a hackathon in progress: 1500 people, 375 teams and
// 38 rooms. It uses the same functions as the app, so it also tests them.
//   npm run demo          fill the project
//   npm run demo:clear    remove everything again
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildRota } from "../modules/duty/rota.ts";
import { scheduleTemplate } from "../modules/event/template.ts";
import { allocateRooms, type Room, type Team } from "../modules/rooms/allocate.ts";
import {
  connect,
  DEMO_DOMAIN,
  demoEmail,
  must,
  refuseRealData,
  setting,
  signIn,
} from "./demo-project.ts";

const HOUR = 3_600_000;
const PEOPLE = 1500;
const TEAM_SIZE = 4;
const ROOMS = 38;
const PARTICIPANT_LOGINS = 20;
const STAFF = { admin: 2, coordinator: 76, volunteer: 8, judge: 6 };

const FIRST =
  "Aarav Ananya Arjun Diya Ishaan Kavya Kabir Meera Neha Rohan Simran Vivaan Tara Zoya Harleen Yash Riya Dev Navya Karan".split(
    " ",
  );
const LAST =
  "Sharma Singh Kaur Verma Gill Mehta Rana Bansal Thakur Sethi Arora Chauhan Malhotra Dhillon Kapoor Saini".split(
    " ",
  );
const TRACKS = ["Health", "Education", "Climate", "FinTech", "Open innovation"];
const nameOf = (n: number) =>
  `${FIRST[n % FIRST.length]} ${LAST[Math.floor(n / FIRST.length) % LAST.length]}`;

const full = connect(setting("SUPABASE_SECRET_KEY"));
await refuseRealData(full);
if (process.argv.includes("--clear")) await clear();
else await fill();

async function listDemoLogins() {
  const ids: string[] = [];
  for (let page = 1; ; page++) {
    const { users } = must(await full.auth.admin.listUsers({ page, perPage: 1000 }), "List logins");
    ids.push(
      ...users.filter((user) => user.email?.endsWith(`@${DEMO_DOMAIN}`)).map((user) => user.id),
    );
    if (users.length < 1000) return ids;
  }
}

async function clear() {
  console.log("Removing demo data");
  const tables: [table: string, column: string][] = [
    ["scans", "id"],
    ["rests", "id"],
    ["duty_shifts", "id"],
    ["room_allocations", "team_id"],
    ["participants", "id"],
    ["teams", "id"],
    ["rooms", "id"],
    ["checkpoints", "id"],
    ["schedule_items", "id"],
    ["announcements", "id"],
    ["staff", "email"],
    ["event_settings", "id"],
    ["audit_log", "id"],
  ];
  for (const [table, column] of tables) {
    must(
      await full.from(table).delete().not(column, "is", null).select(column).limit(1),
      `Clear ${table}`,
    );
  }
  for (const id of await listDemoLogins()) {
    must(await full.auth.admin.deleteUser(id), "Delete a login");
  }
  console.log("Done. The project is empty.");
}

async function createLogin(email: string) {
  const { error } = await full.auth.admin.createUser({
    email,
    password: setting("DEMO_PASSWORD"),
    email_confirm: true,
  });
  if (error && error.code !== "email_exists") {
    console.error(`Could not create ${email}: ${error.message}`);
    process.exit(1);
  }
}

async function fill() {
  if (setting("DEMO_PASSWORD").length < 12) {
    console.error("DEMO_PASSWORD must have at least 12 characters.");
    process.exit(1);
  }
  console.log("Creating staff");
  const staff = Object.entries(STAFF).flatMap(([role, count]) =>
    Array.from({ length: count }, (_, i) => ({
      email: demoEmail(`${role}${i + 1}`),
      full_name: nameOf(i * 7 + role.length * 31),
      role,
    })),
  );
  must(await full.from("staff").upsert(staff).select("email"), "Add staff");
  for (const person of staff) await createLogin(person.email);

  const admin = await signIn(demoEmail("admin1"));
  const start = Math.floor(Date.now() / HOUR) * HOUR - 6 * HOUR;
  const event = {
    starts_at: new Date(start).toISOString(),
    ends_at: new Date(start + 24 * HOUR).toISOString(),
  };
  must(
    await admin
      .from("event_settings")
      .insert({
        ...event,
        name: "CodeZen Hackathon (demo)",
        submissions_close_at: new Date(start + 22 * HOUR).toISOString(),
      })
      .select("id"),
    "Set event times",
  );
  must(
    await admin.from("schedule_items").insert(scheduleTemplate(event)).select("id"),
    "Add schedule",
  );
  must(
    await admin
      .from("announcements")
      .insert([
        { title: "Welcome", body: "Your room is on the Now screen. Keep your badge with you." },
        { title: "Dinner at 8 pm", body: "Block C, ground floor. Bring your pass." },
      ])
      .select("id"),
    "Publish announcements",
  );

  console.log(`Importing ${PEOPLE} participants`);
  const people = Array.from({ length: PEOPLE }, (_, i) => {
    const team = Math.floor(i / TEAM_SIZE);
    return {
      full_name: nameOf(i),
      email: demoEmail(`p${i + 1}`),
      phone: `+91 90000 ${String(i).padStart(5, "0")}`,
      college: "Demo College",
      team: `Team ${String(team + 1).padStart(3, "0")}`,
      track: TRACKS[team % TRACKS.length],
    };
  });
  for (let from = 0; from < PEOPLE; from += 500) {
    const result = must(
      await admin.rpc("import_participants", { people: people.slice(from, from + 500) }),
      "Import",
    ) as { errors: unknown[] };
    if (result.errors.length) throw new Error(`Import errors: ${JSON.stringify(result.errors[0])}`);
  }
  for (let i = 1; i <= PARTICIPANT_LOGINS; i++) await createLogin(demoEmail(`p${i}`));

  console.log("Allotting rooms and duties");
  must(
    await admin
      .from("rooms")
      .insert(
        Array.from({ length: ROOMS }, (_, i) => ({
          name: `Lab ${String(i + 1).padStart(2, "0")}`,
          building: `Block ${"ABC"[Math.floor(i / 13)]}`,
          capacity: 40,
        })),
      )
      .select("id"),
    "Add rooms",
  );
  const input = must(await admin.rpc("room_plan_input"), "Read teams") as {
    teams: Team[];
    rooms: Room[];
  };
  const plan = allocateRooms(input.teams, input.rooms);
  must(await admin.rpc("apply_room_plan", { plan: plan.assignments }), "Allot rooms");

  const gates = must(
    await admin
      .from("checkpoints")
      .insert([
        { name: "Main gate", kind: "gate" },
        { name: "Back gate", kind: "gate" },
        { name: "Dinner", kind: "meal" },
      ])
      .select("id, name"),
    "Add checkpoints",
  );
  await makeRota(
    admin,
    "room",
    "coordinator",
    input.rooms.map((room) => room.id),
    event,
  );
  await makeRota(
    admin,
    "checkpoint",
    "volunteer",
    gates.slice(0, 2).map((gate) => gate.id),
    event,
  );

  console.log("Adding arrivals, rests and projects");
  await addActivity(gates[0].id);
  const onDuty = async (post: "room_id" | "checkpoint_id") => {
    const [shift] = must(
      await full
        .from("duty_shifts")
        .select("user_id")
        .not(post, "is", null)
        .not("checked_in_at", "is", null)
        .order("starts_at")
        .limit(1),
      "Find who is on duty",
    );
    const { user } = must(await full.auth.admin.getUserById(shift.user_id), "Read a login");
    return user?.email;
  };
  console.log(`
Done. Sign in with the DEMO_PASSWORD from .env.local:
  Admin         ${demoEmail("admin1")}
  Coordinator   ${await onDuty("room_id")} (on duty now)
  Volunteer     ${await onDuty("checkpoint_id")} (on duty now)
  Judge         ${demoEmail("judge1")}
  Participant   ${demoEmail("p1")}`);
}

async function makeRota(
  admin: SupabaseClient,
  kind: "room" | "checkpoint",
  role: string,
  posts: string[],
  event: { starts_at: string; ends_at: string },
) {
  const members = must(await admin.from("profiles").select("id").eq("role", role), "Read staff");
  const rota = buildRota({
    people: members.map((member) => member.id),
    posts,
    startsAt: event.starts_at,
    endsAt: event.ends_at,
    shiftHours: 4,
    breakHours: 4,
  });
  must(await admin.rpc("apply_rota", { kind, shifts: rota.shifts }), "Save rota");
  // Whoever has a shift now is already on duty.
  const now = new Date().toISOString();
  must(
    await full
      .from("duty_shifts")
      .update({ checked_in_at: now })
      .lte("starts_at", now)
      .gt("ends_at", now)
      .select("id"),
    "Check in",
  );
}

async function addActivity(gate: string) {
  const people: { id: string; team_id: string }[] = [];
  for (let from = 0; from < PEOPLE; from += 1000) {
    people.push(
      ...must(
        await full
          .from("participants")
          .select("id, team_id")
          .order("id")
          .range(from, from + 999),
        "Read participants",
      ),
    );
  }
  const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString();
  const scan = (participant_id: string, direction: string, scanned_at: string) => ({
    id: crypto.randomUUID(),
    participant_id,
    checkpoint_id: gate,
    kind: "gate",
    direction,
    scanned_at,
  });
  const arrived = people.filter((_, i) => i % 20 !== 0);
  const scans = arrived.flatMap((person, i) => [
    scan(person.id, "in", ago(6 - (i % 60) / 60)),
    ...(i % 16 === 0 ? [scan(person.id, "out", ago(0.1 + (i % 7) / 10))] : []),
  ]);
  for (let from = 0; from < scans.length; from += 500) {
    must(
      await full
        .from("scans")
        .insert(scans.slice(from, from + 500))
        .select("id"),
      "Add scans",
    );
  }

  const rooms = new Map(
    must(await full.from("room_allocations").select("team_id, room_id"), "Read rooms").map(
      (row) => [row.team_id, row.room_id],
    ),
  );
  const resting = arrived.filter((_, i) => i % 16 === 5).slice(0, 80);
  must(
    await full
      .from("rests")
      .insert(
        resting.map((person, i) => {
          const started = i < 3 ? 2.05 : (i % 18) / 10;
          return {
            participant_id: person.id,
            room_id: rooms.get(person.team_id),
            started_at: ago(started),
            due_at: ago(started - 2),
          };
        }),
      )
      .select("id"),
    "Add rests",
  );
  const teams = [...new Set(people.map((person) => person.team_id))];
  must(
    await full
      .from("submissions")
      .insert(
        teams.slice(0, 120).map((team_id, i) => ({
          team_id,
          title: `Demo project ${i + 1}`,
          repo_url: `https://github.com/example/project-${i + 1}`,
        })),
      )
      .select("team_id"),
    "Add projects",
  );
}
