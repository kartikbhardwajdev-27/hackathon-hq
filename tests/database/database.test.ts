// Runs the real migrations in an in-memory Postgres, with small stand-ins for
// the parts Supabase normally provides.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { beforeEach, describe, expect, test } from "vitest";

let db: PGlite;
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const [ADMIN, VOLUNTEER, PLAYER_A, PLAYER_B, COORD_1, COORD_2, JUDGE, PLAYER_A2] =
  [1, 2, 3, 4, 5, 6, 7, 8].map(id);
const [TEAM_A, TEAM_B, ROOM_1, ROOM_2, GATE, LUNCH] = [11, 12, 21, 22, 31, 32].map(id);
const [PERSON_A, PERSON_B, PERSON_A2] = [41, 42, 43].map(id);
const [SHIFT_1, SHIFT_2, SHIFT_GATE, SHIFT_LUNCH, SHIFT_NEXT] = [51, 52, 53, 54, 55].map(id);

async function as<T = Record<string, unknown>>(user: string, sql: string, params: unknown[] = []) {
  await db.exec(`set role authenticated; set app.uid = '${user}'`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role; reset app.uid");
  }
}
const count = async (user: string, table: string) => (await as(user, `select 1 from ${table}`)).length;
const alerts = async (user: string) =>
  (await db.query<{ title: string }>(
    "select title from notifications where user_id = $1 order by created_at, title", [user],
  )).rows.map((row) => row.title);

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const scan = (n: number, checkpoint: string, direction = "in", at = minutesAgo(5)) => ({
  id: id(n), participant_id: PERSON_A, checkpoint_id: checkpoint, direction, scanned_at: at,
});
const record = async (user: string, scans: unknown[]) =>
  (await as<{ status: string }>(user, "select * from record_scans($1::jsonb)", [
    JSON.stringify(scans),
  ])).map((row) => row.status);

const startRest = async (user: string, person: string, reason: string | null = null) =>
  (await as<{ id: string }>(user, "select * from start_rest($1, $2)", [person, reason]))[0].id;
const endRest = (user: string, rest: string) => as(user, "select end_rest($1)", [rest]);
/** Makes an existing rest look as if it began and ended earlier. */
const ageRests = (hours: number) =>
  db.exec(`update rests set started_at = started_at - interval '${hours} hours',
    due_at = due_at - interval '${hours} hours', ended_at = ended_at - interval '${hours} hours'`);
const minuteCheck = () => db.exec("select run_minute_checks()");

beforeEach(async () => {
  db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema realtime;
    grant usage on schema auth, realtime to authenticated;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create table realtime.messages (payload jsonb, event text, topic text);
    create function realtime.topic() returns text language sql as $$ select '' $$;
    create function realtime.send(p jsonb, e text, t text, private boolean) returns void
      language sql as $$ insert into realtime.messages values (p, e, t) $$;
    -- Same open defaults as Supabase, so the tests prove that the lock-down works.
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
  `);
  const files = readdirSync("supabase/migrations").sort();
  for (const file of files.filter((name) => !name.includes("every_minute"))) {
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }
  await db.exec(`
    insert into teams (id, name) values ('${TEAM_A}', 'A'), ('${TEAM_B}', 'B');
    insert into participants (id, team_id, full_name, email) values
      ('${PERSON_A}', '${TEAM_A}', 'Asha Singh', 'a@example.com'),
      ('${PERSON_A2}', '${TEAM_A}', 'Aman Gill', 'a2@example.com'),
      ('${PERSON_B}', '${TEAM_B}', 'Bina Rao', 'b@example.com');
    insert into auth.users values
      ('${ADMIN}', 'admin@example.com', now()), ('${VOLUNTEER}', 'v@example.com', now()),
      ('${PLAYER_A}', 'A@example.com', now()), ('${PLAYER_A2}', 'a2@example.com', now()),
      ('${PLAYER_B}', 'b@example.com', now()), ('${COORD_1}', 'c1@example.com', now()),
      ('${COORD_2}', 'c2@example.com', now()), ('${JUDGE}', 'j@example.com', now());
    update profiles set role = 'admin' where id = '${ADMIN}';
    update profiles set role = 'volunteer' where id = '${VOLUNTEER}';
    update profiles set role = 'coordinator' where id in ('${COORD_1}', '${COORD_2}');
    update profiles set role = 'judge' where id = '${JUDGE}';
    insert into event_settings (starts_at, ends_at, submissions_close_at)
      values (now() - interval '10 hours', now() + interval '14 hours', now() + interval '12 hours');
    insert into rooms (id, name, capacity) values ('${ROOM_1}', 'Lab 1', 2), ('${ROOM_2}', 'Lab 2', 2);
    insert into room_allocations (team_id, room_id) values
      ('${TEAM_A}', '${ROOM_1}'), ('${TEAM_B}', '${ROOM_2}');
    insert into checkpoints (id, name, kind) values
      ('${GATE}', 'Main gate', 'gate'), ('${LUNCH}', 'Lunch', 'meal');
    insert into duty_shifts (id, user_id, room_id, checkpoint_id, starts_at, ends_at, checked_in_at) values
      ('${SHIFT_1}', '${COORD_1}', '${ROOM_1}', null, now() - interval '3 hours', now() + interval '5 minutes', now()),
      ('${SHIFT_2}', '${COORD_2}', '${ROOM_2}', null, now() - interval '3 hours', now() + interval '5 minutes', now()),
      ('${SHIFT_GATE}', '${VOLUNTEER}', null, '${GATE}', now() - interval '3 hours', now() + interval '1 hour', now()),
      ('${SHIFT_LUNCH}', '${VOLUNTEER}', null, '${LUNCH}', now() + interval '2 hours', now() + interval '3 hours', null),
      ('${SHIFT_NEXT}', '${COORD_2}', '${ROOM_1}', null, now() + interval '5 minutes', now() + interval '4 hours', null);
    insert into submissions (team_id, repo_url) values ('${TEAM_A}', 'x'), ('${TEAM_B}', 'y');
    insert into judge_assignments values ('${JUDGE}', '${TEAM_A}');
  `);
}, 60_000);

describe("access", () => {
  test("participants see only their own team", async () => {
    expect(await count(PLAYER_A, "participants")).toBe(2);
    expect(await count(PLAYER_A, "teams")).toBe(1);
    expect(await count(PLAYER_A, "submissions")).toBe(1);
    for (const table of ["scans", "scores", "duty_shifts", "audit_log", "checkpoints"]) {
      expect(await count(PLAYER_A, table), table).toBe(0);
    }
  });

  test("participants cannot promote themselves or edit another team", async () => {
    await as(PLAYER_A, "update profiles set role = 'admin'");
    expect(await as(PLAYER_A, "select role from profiles")).toEqual([{ role: "participant" }]);
    await as(PLAYER_A, `update submissions set repo_url = 'hacked' where team_id = '${TEAM_B}'`);
    await as(PLAYER_A, `update participants set team_id = '${TEAM_B}'`);
    expect(await as(PLAYER_B, "select repo_url from submissions")).toEqual([{ repo_url: "y" }]);
    expect(await count(PLAYER_B, "participants")).toBe(1);
  });

  test("participants cannot use staff actions or internal functions", async () => {
    const attacks = [
      `select start_rest('${PERSON_A}', 'please')`,
      `select check_in_duty('${SHIFT_1}')`,
      "select * from find_participant('Bina')",
      "select apply_room_plan('[]')",
      "select * from record_scans('[]')",
      `select notify_users(array['${PLAYER_B}']::uuid[], 'x', 'fake', 'fake')`,
      "select run_minute_checks()",
      `select * from rest_blocked('${PERSON_B}')`,
      "insert into announcements (title, body) values ('fake', 'fake')",
      `insert into rests (participant_id, room_id, due_at) values ('${PERSON_A}', '${ROOM_1}', now())`,
      `insert into judge_assignments values ('${PLAYER_A}', '${TEAM_A}')`,
    ];
    for (const sql of attacks) await expect(as(PLAYER_A, sql), sql).rejects.toThrow();
  });

  test("a visitor who is not logged in gets nothing", async () => {
    await db.exec("set role anon");
    for (const table of ["participants", "teams", "rests", "profiles", "announcements"]) {
      expect((await db.query(`select 1 from ${table}`)).rows, table).toEqual([]);
    }
    await expect(db.query("select * from find_participant('Asha')")).rejects.toThrow("permission denied");
    await db.exec("reset role");
  });

  test("an unconfirmed email is not linked to a registration", async () => {
    await db.exec(`update participants set user_id = null where id = '${PERSON_B}';
      insert into auth.users values ('${id(9)}', 'b@example.com', null)`);
    expect(await count(id(9), "participants")).toBe(0);
    await db.exec(`update auth.users set email_confirmed_at = now() where id = '${id(9)}'`);
    expect(await count(id(9), "participants")).toBe(1);
  });

  test("coordinators see only their room, and only until handover", async () => {
    const names = () => as(COORD_1, "select full_name from participants order by full_name");
    expect(await names()).toEqual([{ full_name: "Aman Gill" }, { full_name: "Asha Singh" }]);
    await as(COORD_2, `select check_in_duty('${SHIFT_NEXT}')`);
    await as(COORD_1, `select hand_over_duty('${SHIFT_1}', 'All calm')`);
    expect(await names()).toEqual([]);
  });

  test("judges see and score only assigned teams", async () => {
    expect(await count(JUDGE, "submissions")).toBe(1);
    const score = (team: string) =>
      as(JUDGE, `insert into scores values ('${team}', '${JUDGE}', 'idea', 8)`);
    await score(TEAM_A);
    await expect(score(TEAM_B)).rejects.toThrow("row-level security");
  });

  test("admins see everyone but cannot rewrite history", async () => {
    expect(await count(ADMIN, "participants")).toBe(3);
    await startRest(COORD_1, PERSON_A);
    await as(ADMIN, "delete from rests");
    await as(ADMIN, "delete from audit_log");
    expect(await count(ADMIN, "rests")).toBe(1);
    expect(await count(ADMIN, "audit_log")).toBeGreaterThan(0);
  });

  test("submissions lock at the deadline", async () => {
    const edit = () => as(PLAYER_A, "update submissions set repo_url = 'new' returning 1 as ok");
    expect(await edit()).toHaveLength(1);
    await db.exec("update event_settings set submissions_close_at = now() - interval '1 minute'");
    expect(await edit()).toHaveLength(0);
  });
});

describe("rest", () => {
  test("a coordinator can log rest only in their own room", async () => {
    await startRest(COORD_1, PERSON_A);
    await expect(startRest(COORD_1, PERSON_B)).rejects.toThrow("not in a room you are on duty in");
    await expect(startRest(VOLUNTEER, PERSON_B)).rejects.toThrow("not in a room");
  });

  test("rest lasts 2 hours, and the next one needs a gap", async () => {
    const rest = await startRest(COORD_1, PERSON_A);
    const [{ hours }] = await as<{ hours: number }>(PLAYER_A,
      "select (extract(epoch from due_at - started_at) / 3600)::int as hours from rests");
    expect(hours).toBe(2);
    await expect(startRest(COORD_1, PERSON_A)).rejects.toThrow("Already resting");
    await endRest(COORD_1, rest);
    await expect(startRest(COORD_1, PERSON_A)).rejects.toThrow("Too soon");
    expect((await as(PLAYER_A, "select reason from my_rest_status()"))[0].reason).toContain("Too soon");
    await ageRests(3);
    await startRest(COORD_1, PERSON_A);
  });

  test("no rest in the first 3 hours, unless a reason is recorded", async () => {
    await db.exec("update event_settings set starts_at = now() - interval '1 hour'");
    await expect(startRest(COORD_1, PERSON_A)).rejects.toThrow("Too early");
    await expect(startRest(COORD_1, PERSON_A, "  ")).rejects.toThrow("Too early");
    await startRest(COORD_1, PERSON_A, "Feeling sick");
    expect(await count(PLAYER_A, "rests")).toBe(1);
    expect(await count(PLAYER_A2, "rests")).toBe(0); // the reason stays private from teammates
  });

  test("someone outside cannot be resting inside", async () => {
    await record(VOLUNTEER, [scan(101, GATE, "out")]);
    await expect(startRest(COORD_1, PERSON_A)).rejects.toThrow("Scanned out");
  });

  test("the optional team rule keeps someone awake", async () => {
    await db.exec("update event_settings set min_team_awake = 1");
    await startRest(COORD_1, PERSON_A);
    await expect(startRest(COORD_1, PERSON_A2)).rejects.toThrow("Too many teammates");
  });

  test("overdue: coordinator is told once, rings the team, then admins are told", async () => {
    const rest = await startRest(COORD_1, PERSON_A);
    await minuteCheck();
    expect(await alerts(COORD_1)).toEqual([]);

    await db.exec("update rests set due_at = now()");
    await minuteCheck();
    await minuteCheck();
    expect(await alerts(COORD_1)).toEqual(["Rest limit exceeded"]);
    expect(await alerts(COORD_2)).not.toContain("Rest limit exceeded");
    expect(await alerts(PLAYER_A)).toEqual(["Rest time is over"]);

    await expect(as(COORD_2, "select alarm_team($1)", [rest])).rejects.toThrow("in your room");
    await as(COORD_1, "select alarm_team($1)", [rest]);
    expect(await alerts(PLAYER_A2)).toEqual(["Rest time is over"]);
    expect(await alerts(PLAYER_B)).toEqual([]);

    await db.exec("update rests set due_at = now() - interval '15 minutes'");
    await minuteCheck();
    expect(await alerts(ADMIN)).toEqual(["Overdue rest not resolved"]);
  });

  test("if nobody is on duty, the overdue alert goes to admins", async () => {
    await startRest(COORD_1, PERSON_A);
    await db.exec(`update duty_shifts set ended_at = now() where id = '${SHIFT_1}';
      update rests set due_at = now()`);
    await minuteCheck();
    expect(await alerts(ADMIN)).toEqual(["Rest limit exceeded"]);
  });

  test("an open rest passes to the next coordinator", async () => {
    const rest = await startRest(COORD_1, PERSON_A);
    await as(COORD_2, `select check_in_duty('${SHIFT_NEXT}')`);
    await as(COORD_1, `select hand_over_duty('${SHIFT_1}', 'Asha is resting')`);
    await expect(endRest(COORD_1, rest)).rejects.toThrow("in your room");
    expect(await as(COORD_2, `select handover_note from duty_shifts where id = '${SHIFT_1}'`))
      .toEqual([{ handover_note: "Asha is resting" }]);
    await endRest(COORD_2, rest);
  });
});

describe("duty", () => {
  test("a coordinator cannot leave before the replacement checks in", async () => {
    await expect(as(COORD_1, `select hand_over_duty('${SHIFT_1}', '')`)).rejects.toThrow("Wait until");
  });

  test("a coordinator cannot check in to someone else's shift, or see a room before checking in", async () => {
    await expect(as(COORD_1, `select check_in_duty('${SHIFT_NEXT}')`)).rejects.toThrow("your own shift");
    expect(await count(COORD_2, "participants")).toBe(1);
  });

  test("nobody can be on two duties at once", async () => {
    await expect(as(ADMIN, `insert into duty_shifts (user_id, room_id, starts_at, ends_at)
      values ('${COORD_1}', '${ROOM_2}', now(), now() + interval '1 hour')`)).rejects.toThrow("exclusion");
  });

  test("a swap needs the colleague's acceptance", async () => {
    await expect(as(COORD_1, `select accept_shift('${SHIFT_NEXT}')`)).rejects.toThrow("not offered");
    await expect(as(COORD_2, `select offer_shift('${SHIFT_NEXT}', '${PLAYER_A}')`)).rejects.toThrow("same role");
    await as(COORD_2, `select offer_shift('${SHIFT_NEXT}', '${COORD_1}')`);
    await as(COORD_1, `select accept_shift('${SHIFT_NEXT}')`);
    expect(await count(COORD_2, `duty_shifts where id = '${SHIFT_NEXT}'`)).toBe(0);
    expect(await alerts(ADMIN)).toEqual(["Shift swapped"]);
  });

  test("a missing coordinator is reported to admins once", async () => {
    await db.exec(`delete from duty_shifts where id = '${SHIFT_2}';
      update duty_shifts set starts_at = now() - interval '10 minutes',
        ends_at = now() + interval '1 minute' where id = '${SHIFT_NEXT}'`);
    await minuteCheck();
    await minuteCheck();
    expect(await alerts(ADMIN)).toEqual(["Coordinator has not checked in"]);
    expect(await alerts(COORD_2)).toEqual(["Your duty is starting"]);
  });
});

describe("scans, rooms and live messages", () => {
  test("retries are safe, and volunteers scan only at their own checkpoint and time", async () => {
    expect(await record(VOLUNTEER, [scan(101, GATE)])).toEqual(["recorded"]);
    expect(await record(VOLUNTEER, [
      scan(101, GATE), scan(102, id(99)), scan(103, LUNCH), scan(104, GATE, "in", minutesAgo(-60)),
    ])).toEqual(["already_synced", "unknown", "not_allowed", "not_allowed"]);
  });

  test("a second meal is refused", async () => {
    expect(await record(ADMIN, [scan(101, LUNCH), scan(102, LUNCH)])).toEqual(["recorded", "duplicate_meal"]);
  });

  test("break list shows a person only while they are outside", async () => {
    const outside = () => count(COORD_1, "participants_outside");
    await record(VOLUNTEER, [scan(111, GATE, "in", minutesAgo(90)), scan(112, GATE, "out", minutesAgo(30))]);
    expect(await outside()).toBe(1);
    expect(await count(COORD_2, "participants_outside")).toBe(0);
    await record(VOLUNTEER, [scan(113, GATE, "in", minutesAgo(10))]);
    expect(await outside()).toBe(0);
  });

  test("gate search shows no contact details", async () => {
    const [row] = await as(VOLUNTEER, "select * from find_participant('bin')");
    expect(Object.keys(row)).toEqual(["id", "full_name", "team", "college"]);
  });

  test("an overfull room plan is rejected and the old plan survives", async () => {
    const plan = [TEAM_A, TEAM_B].map((team_id) => ({ team_id, room_id: ROOM_1 }));
    await expect(as(ADMIN, "select apply_room_plan($1::jsonb)", [JSON.stringify(plan)]))
      .rejects.toThrow("over capacity");
    expect(await count(ADMIN, `room_allocations where room_id = '${ROOM_2}'`)).toBe(1);
  });

  test("an emergency reaches the room's coordinator and all admins", async () => {
    await as(PLAYER_A, `insert into help_tickets (team_id, message, is_emergency)
      values ('${TEAM_A}', 'Someone fainted', true)`);
    expect(await alerts(COORD_1)).toEqual(["EMERGENCY"]);
    expect(await alerts(ADMIN)).toEqual(["EMERGENCY"]);
    expect(await alerts(COORD_2)).toEqual([]);
  });

  test("the shared feed carries announcements and alarms, but no personal data", async () => {
    await as(ADMIN, "insert into announcements (title, body) values ('Lunch', 'Block B')");
    const rest = await startRest(COORD_1, PERSON_A, null);
    await as(COORD_1, "select alarm_team($1)", [rest]);

    const readAsVisitor = async () => {
      await db.exec("set role anon");
      const { rows } = await db.query<{ feed: any }>("select public_feed() as feed");
      await db.exec("reset role");
      return rows[0].feed;
    };
    const feed = await readAsVisitor();
    expect(feed.announcements).toMatchObject([{ title: "Lunch" }]);
    expect(feed.alarmed_teams).toEqual([TEAM_A]);
    expect(feed.next_check_seconds).toBe(60);
    expect(JSON.stringify(feed)).not.toMatch(/Asha|Aman|example.com/);

    await endRest(COORD_1, rest);
    expect((await readAsVisitor()).alarmed_teams).toEqual([]);
  });

  test("only staff use live connections, and only for their own alerts", async () => {
    await db.exec(`insert into realtime.messages values ('{}', 'x', 'x');
      alter table realtime.messages enable row level security;
      grant select on realtime.messages to authenticated`);
    const canListen = async (user: string, topic: string) => {
      await db.exec(`create or replace function realtime.topic() returns text
        language sql as $$ select '${topic}' $$`);
      return (await as(user, "select 1 from realtime.messages")).length > 0;
    };
    expect(await canListen(COORD_1, `user:${COORD_1}`)).toBe(true);
    expect(await canListen(COORD_1, `user:${COORD_2}`)).toBe(false);
    expect(await canListen(PLAYER_A, `user:${PLAYER_A}`)).toBe(false);
    expect(await canListen(JUDGE, `user:${JUDGE}`)).toBe(false);
  });

  test("live messages are sent to staff only", async () => {
    const rest = await startRest(COORD_1, PERSON_A);
    await as(COORD_1, "select alarm_team($1)", [rest]);
    await db.exec("update rests set due_at = now()");
    await minuteCheck();
    const { rows } = await db.query<{ topic: string }>("select distinct topic from realtime.messages");
    // COORD_2 is included because their next duty is about to start.
    expect(rows.map((row) => row.topic).sort()).toEqual([`user:${COORD_1}`, `user:${COORD_2}`]);
    expect(await alerts(PLAYER_A2)).toEqual(["Rest time is over"]); // saved, but not sent live
  });
});
