// Runs the real migrations in an in-memory Postgres, with small stand-ins for
// the parts Supabase normally provides.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, expect, test } from "vitest";

const db = new PGlite();
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const [ADMIN, VOLUNTEER, PLAYER_A, PLAYER_B] = [1, 2, 3, 4].map(id);
const [TEAM_A, TEAM_B, ROOM, GATE, LUNCH] = [11, 12, 21, 31, 32].map(id);
const [PERSON_A, PERSON_B] = [41, 42].map(id);

async function as<T>(user: string, sql: string, params: unknown[] = []) {
  await db.exec(`set role authenticated; set app.uid = '${user}'`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role");
  }
}

const scan = (n: number, checkpoint: string, direction = "in", at = "2027-02-01T10:00:00Z") => ({
  id: id(n), participant_id: PERSON_A, checkpoint_id: checkpoint, direction, scanned_at: at,
});
const record = (user: string, scans: unknown[]) =>
  as<{ status: string }>(user, "select * from record_scans($1::jsonb)", [JSON.stringify(scans)])
    .then((rows) => rows.map((row) => row.status));

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema realtime;
    grant usage on schema auth, realtime to authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create table realtime.messages (payload jsonb, event text, topic text);
    create function realtime.topic() returns text language sql as $$ select 'event:live' $$;
    create function realtime.send(p jsonb, e text, t text, private boolean) returns void
      language sql as $$ insert into realtime.messages values (p, e, t) $$;
    alter default privileges in schema public grant all on tables to authenticated;
  `);
  for (const file of readdirSync("supabase/migrations").sort()) {
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }
  await db.exec(`
    insert into auth.users values ('${ADMIN}'), ('${VOLUNTEER}'), ('${PLAYER_A}'), ('${PLAYER_B}');
    insert into profiles values ('${ADMIN}', 'Admin', 'admin'), ('${VOLUNTEER}', 'Vol', 'volunteer'),
      ('${PLAYER_A}', 'A', 'participant'), ('${PLAYER_B}', 'B', 'participant');
    insert into teams (id, name) values ('${TEAM_A}', 'A'), ('${TEAM_B}', 'B');
    insert into participants (id, user_id, team_id, full_name, email) values
      ('${PERSON_A}', '${PLAYER_A}', '${TEAM_A}', 'A', 'a@example.com'),
      ('${PERSON_B}', '${PLAYER_B}', '${TEAM_B}', 'B', 'b@example.com');
    insert into rooms (id, name, capacity) values ('${ROOM}', 'Lab 1', 1);
    insert into checkpoints (id, name, kind) values
      ('${GATE}', 'Main gate', 'gate'), ('${LUNCH}', 'Lunch', 'meal');
  `);
}, 60_000);

test("retrying a scan is safe, and a second meal is refused", async () => {
  expect(await record(VOLUNTEER, [scan(101, LUNCH)])).toEqual(["recorded"]);
  expect(await record(VOLUNTEER, [scan(101, LUNCH), scan(102, LUNCH), scan(103, id(99))])).toEqual([
    "already_synced", "duplicate_meal", "unknown",
  ]);
});

test("participants cannot record scans or allot rooms", async () => {
  await expect(record(PLAYER_A, [scan(104, GATE)])).rejects.toThrow("Only staff");
  await expect(as(VOLUNTEER, "select apply_room_plan('[]')")).rejects.toThrow("Only admins");
});

test("break list shows a person only while they are outside", async () => {
  const outside = () => as(VOLUNTEER, "select participant_id from participants_outside");
  await record(VOLUNTEER, [scan(111, GATE, "in", "2027-02-01T09:00:00Z")]);
  await record(VOLUNTEER, [scan(112, GATE, "out", "2027-02-01T11:00:00Z")]);
  expect(await outside()).toEqual([{ participant_id: PERSON_A }]);
  await record(VOLUNTEER, [scan(113, GATE, "in", "2027-02-01T11:20:00Z")]);
  expect(await outside()).toEqual([]);
});

test("an overfull room plan is rejected and the old plan survives", async () => {
  const apply = (teams: string[]) =>
    as(ADMIN, "select apply_room_plan($1::jsonb)", [
      JSON.stringify(teams.map((team_id) => ({ team_id, room_id: ROOM }))),
    ]);
  await apply([TEAM_A]);
  await expect(apply([TEAM_A, TEAM_B])).rejects.toThrow("over capacity");
  expect(await as(ADMIN, "select team_id from room_allocations")).toEqual([{ team_id: TEAM_A }]);
});

test("participants see only their own team, and cannot make themselves admin", async () => {
  expect(await as(PLAYER_A, "select id from participants")).toEqual([{ id: PERSON_A }]);
  expect(await as(PLAYER_A, "select * from scans")).toEqual([]);
  await as(PLAYER_A, "update profiles set role = 'admin'");
  expect(await as(PLAYER_A, "select role from profiles")).toEqual([{ role: "participant" }]);
});

test("only admins can announce, and the announcement goes live", async () => {
  const sql = "insert into announcements (title, body) values ('Lunch', 'Block B')";
  await expect(as(PLAYER_A, sql)).rejects.toThrow("row-level security");
  await as(ADMIN, sql);
  const { rows } = await db.query("select event, topic from realtime.messages");
  expect(rows).toEqual([{ event: "announcements.insert", topic: "event:live" }]);
});
