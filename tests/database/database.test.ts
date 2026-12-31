import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  ADMIN,
  COORD_1,
  COORD_2,
  GATE,
  id,
  JUDGE,
  LUNCH,
  minutesAgo,
  PERSON_A,
  PERSON_A2,
  PERSON_B,
  PLAYER_A,
  PLAYER_A2,
  PLAYER_B,
  ROOM_1,
  ROOM_2,
  SHIFT_1,
  SHIFT_2,
  SHIFT_GATE,
  SHIFT_NEXT,
  TEAM_A,
  TEAM_B,
  TestDatabase,
  VOLUNTEER,
} from "./helpers";

let db: TestDatabase;
beforeEach(async () => {
  db = await TestDatabase.create();
}, 60_000);
afterEach(() => db.close());

const scan = (
  n: number,
  checkpoint: string,
  direction = "in",
  at = minutesAgo(5),
  person = PERSON_A,
) => ({
  id: id(n),
  participant_id: person,
  checkpoint_id: checkpoint,
  direction,
  scanned_at: at,
});
const record = async (user: string, ...scans: unknown[]) =>
  (await db.call(user, "record_scans", scans)).map((r: { status: string }) => r.status);
const names = (board: { people: { full_name: string }[] } | null) =>
  board?.people.map((p) => p.full_name) ?? null;

const ALL_TABLES = [
  "announcements",
  "audit_log",
  "checkpoints",
  "duty_shifts",
  "event_settings",
  "help_tickets",
  "judge_assignments",
  "notifications",
  "participants",
  "profiles",
  "rests",
  "room_allocations",
  "rooms",
  "scans",
  "schedule_items",
  "scores",
  "staff",
  "submissions",
  "teams",
];

describe("access", () => {
  test("every table is covered by this test and has row security on", async () => {
    const tables = await db.rows<{ relname: string; relrowsecurity: boolean }>(
      `select relname, relrowsecurity from pg_class
       where relnamespace = 'public'::regnamespace and relkind = 'r' order by relname`,
    );
    expect(tables.map((t) => t.relname)).toEqual(ALL_TABLES);
    expect(tables.every((t) => t.relrowsecurity)).toBe(true);
  });

  test("a visitor can read the shared feed and nothing else", async () => {
    for (const table of ALL_TABLES) {
      await expect(db.as(null, `select 1 from ${table}`), table).rejects.toThrow(
        "permission denied",
      );
    }
    const open = await db.rows<{ name: string }>(
      `select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'private') and p.prosecdef is not null
         and has_function_privilege('anon', p.oid, 'execute')
         and not exists (select 1 from pg_depend where objid = p.oid and deptype = 'e')`,
    );
    expect(open.map((f) => f.name)).toEqual(["public_feed"]);
  });

  test("a participant sees only themselves and their team", async () => {
    const home = await db.call(PLAYER_A, "my_home");
    expect(home.full_name).toBe("Asha Singh");
    expect(home.team.members).toEqual(["Aman Gill", "Asha Singh"]);
    expect(home.room.name).toBe("Lab 1");
    expect(JSON.stringify(home)).not.toMatch(/Bina|222|x\.test"/);

    expect(await db.as(PLAYER_A, "select full_name from participants")).toEqual([
      { full_name: "Asha Singh" },
    ]);
    expect(await db.as(PLAYER_A, "select title from submissions")).toEqual([{ title: "App A" }]);
    for (const table of [
      "scans",
      "scores",
      "duty_shifts",
      "audit_log",
      "staff",
      "rests",
      "rooms",
      "teams",
    ]) {
      expect(await db.as(PLAYER_A, `select 1 from ${table}`), table).toEqual([]);
    }
  });

  test("a participant cannot use any staff action", async () => {
    const attacks = [
      "update profiles set role = 'admin'",
      `insert into staff values ('a@x.test', 'Me', 'admin')`,
      `update participants set team_id = '${TEAM_B}' returning id`,
      `insert into rests (participant_id, room_id, due_at) values ('${PERSON_A}', '${ROOM_1}', now())`,
      `insert into judge_assignments values ('${PLAYER_A}', '${TEAM_A}')`,
      `insert into announcements (title, body) values ('fake', 'fake')`,
      `insert into submissions (team_id, title, repo_url) values ('${id(99)}', 'x', 'https://x')`,
      `insert into help_tickets (team_id, message) values ('${TEAM_B}', 'fake')`,
      `insert into help_tickets (team_id, message, raised_by) values ('${TEAM_A}', 'fake', '${PLAYER_B}')`,
      `update help_tickets set message = 'x'`,
      "select set_staff('a@x.test', 'Me', 'admin')",
      "select remove_staff('admin@x.test')",
      "select list_staff()",
      "select admin_people('')",
      "select admin_overview()",
      "select admin_attendance()",
      "select admin_badges()",
      "select admin_duty()",
      "select help_desk()",
      "select import_participants('[]')",
      "select room_plan_input()",
      "select apply_room_plan('[]')",
      "select apply_rota('room', '[]')",
      "select assign_judges(1)",
      "select judging_results()",
      "select my_judging()",
      `select save_scores('${TEAM_A}', '{}')`,
      "select my_duty()",
      "select record_scans('[]')",
      "select find_participant('Bina')",
      `select start_rest('${PERSON_A}', 'please')`,
      `select check_in_duty('${SHIFT_1}')`,
      `select private.notify_staff(array['${ADMIN}']::uuid[], 'duty', 'fake', 'fake')`,
      "select private.run_minute_checks()",
      `select private.rest_blocked('${PERSON_B}')`,
      `select realtime.topic() from realtime.messages where false; select private.admin_ids()`,
    ];
    for (const sql of attacks) {
      const result = await db.as(PLAYER_A, sql).catch(() => []);
      expect(result, sql).toEqual([]);
    }
    expect(await db.rows("select role from profiles where id = $1", [PLAYER_A])).toEqual([
      { role: "participant" },
    ]);
    expect(await db.rows("select 1 from rests")).toEqual([]);
    expect(await db.rows("select 1 from announcements")).toEqual([]);
    expect(await db.rows("select 1 from help_tickets")).toEqual([]);
    expect(await db.call(PLAYER_A, "room_board", ROOM_1)).toBeNull();
  });

  test("a coordinator sees only their room, and only until handover", async () => {
    expect(names(await db.call(COORD_1, "room_board"))).toEqual(["Aman Gill", "Asha Singh"]);
    expect(await db.call(COORD_1, "room_board", ROOM_2)).toBeNull();
    expect(await db.as(COORD_1, "select 1 from participants")).toEqual([]);

    await db.call(COORD_2, "check_in_duty", SHIFT_NEXT);
    await db.call(COORD_1, "hand_over_duty", SHIFT_1, "All calm");
    expect(await db.call(COORD_1, "room_board")).toBeNull();
    expect(names(await db.call(COORD_2, "room_board", ROOM_1))).toHaveLength(2);
  });

  test("admins see everything but cannot rewrite history", async () => {
    expect((await db.call(ADMIN, "admin_people")).total).toBe(3);
    await db.call(COORD_1, "start_rest", PERSON_A);
    for (const table of ["rests", "audit_log", "scans", "scores", "profiles", "staff"]) {
      await expect(db.as(ADMIN, `delete from ${table}`), table).rejects.toThrow(
        "permission denied",
      );
    }
  });

  test("live alerts: staff only, and only their own", async () => {
    await db.setup("insert into realtime.messages (topic) values ('x')");
    const canListen = async (user: string, topic: string) => {
      await db.setup(`set app.topic = '${topic}'`);
      return (await db.as(user, "select 1 from realtime.messages")).length > 0;
    };
    expect(await canListen(COORD_1, `user:${COORD_1}`)).toBe(true);
    expect(await canListen(COORD_1, `user:${COORD_2}`)).toBe(false);
    expect(await canListen(PLAYER_A, `user:${PLAYER_A}`)).toBe(false);
    expect(await canListen(JUDGE, `user:${JUDGE}`)).toBe(false);
  });
});

describe("login and people", () => {
  const login = (n: number, email: string, confirmed = true) =>
    db.setup(
      `insert into auth.users values ('${id(n)}', '${email}', ${confirmed ? "now()" : "null"})`,
    );
  const profile = async (n: number) =>
    (
      await db.rows<{ role: string; full_name: string }>(
        "select role, full_name from profiles where id = $1",
        [id(n)],
      )
    )[0];

  test("an unconfirmed email gets no staff role and no registration", async () => {
    await db.call(ADMIN, "set_staff", "New@x.test", "New Person", "admin");
    await login(90, "new@x.test", false);
    expect((await profile(90)).role).toBe("participant");
    await db.setup(`update auth.users set email_confirmed_at = now() where id = '${id(90)}'`);
    expect(await profile(90)).toEqual({ role: "admin", full_name: "New Person" });
  });

  test("an email that is not registered can log in but sees nothing", async () => {
    await login(91, "stranger@x.test");
    expect(await profile(91)).toEqual({ role: "participant", full_name: "Guest" });
    expect(await db.call(id(91), "my_home")).toBeNull();
  });

  test("staff roles change at once, and an admin cannot lock themselves out", async () => {
    await db.call(ADMIN, "set_staff", "v@x.test", "Vol", "coordinator");
    expect((await profile(2)).role).toBe("coordinator");
    await db.call(ADMIN, "remove_staff", "v@x.test");
    expect((await profile(2)).role).toBe("participant");
    await expect(db.call(ADMIN, "remove_staff", "admin@x.test")).rejects.toThrow("your own admin");
    await expect(db.call(ADMIN, "set_staff", "admin@x.test", "A", "judge")).rejects.toThrow(
      "your own admin",
    );
    await expect(db.call(ADMIN, "set_staff", "a@x.test", "A", "judge")).rejects.toThrow(
      "registered as a participant",
    );
  });

  test("import adds, updates, links logins and reports bad rows", async () => {
    await login(92, "late@x.test");
    const result = await db.call(ADMIN, "import_participants", [
      { full_name: " Late Comer ", email: "LATE@x.test", team: "gamma", track: "AI" },
      { full_name: "Asha S", email: "a@x.test", team: "ALPHA" },
      { full_name: "", email: "z@x.test" },
      { full_name: "Bad", email: "not-an-email" },
      { full_name: "Staffer", email: "j@x.test" },
      { full_name: "Mate", email: "mate@x.test", team: "Gamma" },
    ]);
    expect([result.added, result.updated]).toEqual([2, 1]);
    expect(result.errors.map((e: { line: number }) => e.line)).toEqual([3, 4, 5]);
    expect((await db.call(id(92), "my_home")).team).toMatchObject({
      name: "gamma",
      members: ["Late Comer", "Mate"],
    });
    expect(await db.rows("select 1 from teams")).toHaveLength(3);
  });

  test("search finds names, emails, teams and phones, in pages of 50", async () => {
    for (const term of ["asha", "a@x", "alpha", "111"]) {
      expect((await db.call(ADMIN, "admin_people", term)).rows.length, term).toBeGreaterThan(0);
    }
    const people = Array.from({ length: 120 }, (_, i) => ({
      full_name: `P${i}`,
      email: `p${i}@x.test`,
    }));
    await db.call(ADMIN, "import_participants", people);
    const page = await db.call(ADMIN, "admin_people", "", 2);
    expect([page.total, page.rows.length]).toEqual([123, 23]);
  });
});

describe("rest", () => {
  test("a coordinator can log rest only in their own room", async () => {
    await db.call(COORD_1, "start_rest", PERSON_A);
    await expect(db.call(COORD_1, "start_rest", PERSON_B)).rejects.toThrow(
      "not in a room you are on duty in",
    );
    await expect(db.call(VOLUNTEER, "start_rest", PERSON_B)).rejects.toThrow("not in a room");
  });

  test("rest lasts 2 hours, and the next one needs a gap", async () => {
    await db.call(COORD_1, "start_rest", PERSON_A);
    const { current } = (await db.call(PLAYER_A, "my_home")).rest;
    expect(Date.parse(current.due_at) - Date.parse(current.started_at)).toBe(120 * 60_000);
    await expect(db.call(COORD_1, "start_rest", PERSON_A, "tired")).rejects.toThrow(
      "Already resting",
    );

    await db.call(COORD_1, "end_rest", await db.openRest(PERSON_A));
    await expect(db.call(COORD_1, "start_rest", PERSON_A)).rejects.toThrow("Too soon");
    expect((await db.call(PLAYER_A, "my_home")).rest.blocked).toBe("Too soon after the last rest");
    await db.ageRests(3);
    await db.call(COORD_1, "start_rest", PERSON_A);
  });

  test("no rest in the first 3 hours, unless a reason is recorded", async () => {
    await db.setup("update event_settings set starts_at = now() - interval '1 hour'");
    await expect(db.call(COORD_1, "start_rest", PERSON_A)).rejects.toThrow("Too early");
    await expect(db.call(COORD_1, "start_rest", PERSON_A, "  ")).rejects.toThrow("Too early");
    await db.call(COORD_1, "start_rest", PERSON_A, "Feeling sick");
    expect(JSON.stringify(await db.call(PLAYER_A2, "my_home"))).not.toContain("sick");
  });

  test("someone outside cannot be resting inside", async () => {
    await record(VOLUNTEER, scan(101, GATE, "out"));
    await expect(db.call(COORD_1, "start_rest", PERSON_A)).rejects.toThrow("Scanned out");
  });

  test("the optional team rule keeps someone awake", async () => {
    await db.setup("update event_settings set min_team_awake = 1");
    await db.call(COORD_1, "start_rest", PERSON_A);
    await expect(db.call(COORD_1, "start_rest", PERSON_A2)).rejects.toThrow("Too many teammates");
  });

  test("overdue: coordinator is told once, alarms the team, then admins are told", async () => {
    await db.call(COORD_1, "start_rest", PERSON_A);
    const rest = await db.openRest(PERSON_A);
    await db.minuteCheck();
    expect(await db.alerts(COORD_1)).toEqual([]);

    await db.setup("update rests set due_at = now()");
    await db.minuteCheck();
    await db.minuteCheck();
    expect(await db.alerts(COORD_1)).toEqual(["Rest limit exceeded"]);
    expect(await db.alerts(COORD_2)).not.toContain("Rest limit exceeded");
    expect(
      await db.rows("select 1 from realtime.messages where topic = $1", [`user:${COORD_1}`]),
    ).toHaveLength(1);

    await expect(db.call(COORD_2, "alarm_team", rest)).rejects.toThrow("in your room");
    expect((await db.call(null, "public_feed")).alarmed_teams).toEqual([]);
    await db.call(COORD_1, "alarm_team", rest);
    expect((await db.call(null, "public_feed")).alarmed_teams).toEqual([TEAM_A]);

    await db.setup("update rests set due_at = now() - interval '15 minutes'");
    await db.minuteCheck();
    expect(await db.alerts(ADMIN)).toEqual(["Overdue rest not resolved"]);
    await db.call(COORD_1, "end_rest", rest);
    expect((await db.call(null, "public_feed")).alarmed_teams).toEqual([]);
  });

  test("if nobody is on duty, the overdue alert goes to admins", async () => {
    await db.call(COORD_1, "start_rest", PERSON_A);
    await db.setup(`update duty_shifts set ended_at = now() where id = '${SHIFT_1}';
      update rests set due_at = now()`);
    await db.minuteCheck();
    expect(await db.alerts(ADMIN)).toEqual(["Rest limit exceeded"]);
  });

  test("an open rest passes to the next coordinator", async () => {
    await db.call(COORD_1, "start_rest", PERSON_A);
    const rest = await db.openRest(PERSON_A);
    await db.call(COORD_2, "check_in_duty", SHIFT_NEXT);
    await db.call(COORD_1, "hand_over_duty", SHIFT_1, "Asha is resting");
    await expect(db.call(COORD_1, "end_rest", rest)).rejects.toThrow("in your room");
    const shift = (await db.call(COORD_2, "my_duty")).shifts.find(
      (s: { id: string }) => s.id === SHIFT_NEXT,
    );
    expect(shift.last_note).toMatchObject({ note: "Asha is resting", from: "Coord One" });
    await db.call(COORD_2, "end_rest", rest);
  });
});

describe("duty", () => {
  test("a coordinator cannot leave before the replacement checks in", async () => {
    await expect(db.call(COORD_1, "hand_over_duty", SHIFT_1)).rejects.toThrow("Wait until");
  });

  test("nobody can check in to someone else's shift", async () => {
    await expect(db.call(COORD_1, "check_in_duty", SHIFT_NEXT)).rejects.toThrow("your own shift");
  });

  test("access ends one hour after a forgotten handover", async () => {
    await db.setup(
      `update duty_shifts set ends_at = now() - interval '61 minutes' where id = '${SHIFT_1}'`,
    );
    expect(await db.call(COORD_1, "room_board")).toBeNull();
  });

  test("nobody can be on two duties at once", async () => {
    await expect(
      db.as(
        ADMIN,
        `insert into duty_shifts (user_id, room_id, starts_at, ends_at)
      values ('${COORD_1}', '${ROOM_2}', now(), now() + interval '1 hour')`,
      ),
    ).rejects.toThrow("one_duty_at_a_time");
  });

  test("a swap needs the colleague's acceptance and cannot overlap", async () => {
    await expect(db.call(COORD_1, "accept_shift", SHIFT_NEXT)).rejects.toThrow("no longer offered");
    await expect(db.call(COORD_2, "offer_shift", SHIFT_NEXT, PLAYER_A)).rejects.toThrow(
      "same role",
    );
    await db.call(COORD_2, "offer_shift", SHIFT_NEXT, COORD_1);
    await db.setup(
      `update duty_shifts set ends_at = now() + interval '6 minutes' where id = '${SHIFT_1}'`,
    );
    await expect(db.call(COORD_1, "accept_shift", SHIFT_NEXT)).rejects.toThrow("overlaps");
    await db.setup(
      `update duty_shifts set ends_at = now() + interval '1 minute' where id = '${SHIFT_1}'`,
    );
    await db.call(COORD_1, "accept_shift", SHIFT_NEXT);
    expect(await db.rows("select user_id from duty_shifts where id = $1", [SHIFT_NEXT])).toEqual([
      { user_id: COORD_1 },
    ]);
    expect(await db.alerts(ADMIN)).toEqual(["Shift swapped"]);
  });

  test("a missing coordinator is reported to admins once", async () => {
    await db.setup(`delete from duty_shifts where id = '${SHIFT_2}';
      update duty_shifts set starts_at = now() - interval '10 minutes',
        ends_at = now() + interval '1 minute' where id = '${SHIFT_NEXT}'`);
    await db.minuteCheck();
    await db.minuteCheck();
    expect(await db.alerts(ADMIN)).toEqual(["Duty not started"]);
    expect(await db.alerts(COORD_2)).toEqual(["Your duty is starting"]);
  });

  test("a new rota replaces only shifts that have not started", async () => {
    const at = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
    const shift = (user_id: string, post_id: string, from: number, to: number) => ({
      user_id,
      post_id,
      starts_at: at(from),
      ends_at: at(to),
    });
    expect(
      await db.call(ADMIN, "apply_rota", "room", [
        shift(COORD_2, ROOM_2, 1, 5),
        shift(VOLUNTEER, ROOM_1, 9, 10),
      ]),
    ).toBe(1);
    const ids = (await db.rows<{ id: string }>("select id from duty_shifts")).map((r) => r.id);
    expect(ids).toEqual(expect.arrayContaining([SHIFT_1, SHIFT_2, SHIFT_GATE]));
    expect(ids).not.toContain(SHIFT_NEXT);
    await expect(
      db.call(ADMIN, "apply_rota", "room", [
        shift(COORD_2, ROOM_2, 1, 5),
        shift(COORD_2, ROOM_1, 4, 6),
      ]),
    ).rejects.toThrow("same time");
  });
});

describe("scans and rooms", () => {
  test("retries are safe, and volunteers scan only at their own checkpoint and time", async () => {
    expect(await record(VOLUNTEER, scan(101, GATE))).toEqual(["recorded"]);
    expect(await record(VOLUNTEER, scan(101, GATE))).toEqual(["already_synced"]);
    expect(await record(VOLUNTEER, scan(102, id(99)))).toEqual(["unknown"]);
    const [denied] = await db.call(VOLUNTEER, "record_scans", [scan(103, LUNCH)]);
    expect(denied).toMatchObject({ status: "not_allowed", full_name: null });
    expect(await record(VOLUNTEER, scan(104, GATE, "in", minutesAgo(-60)))).toEqual([
      "not_allowed",
    ]);
    expect(await record(VOLUNTEER, scan(105, GATE, "in", minutesAgo(600)))).toEqual([
      "not_allowed",
    ]);
  });

  test("the volunteer sees who it is and that they were already inside", async () => {
    await record(VOLUNTEER, scan(101, GATE, "in", minutesAgo(30)));
    const [result] = await db.call(VOLUNTEER, "record_scans", [scan(102, GATE)]);
    expect(result).toMatchObject({
      full_name: "Asha Singh",
      team: "Alpha",
      previous: { direction: "in" },
    });
  });

  test("a second meal is refused", async () => {
    expect(await record(ADMIN, scan(101, LUNCH, "in", minutesAgo(9)), scan(102, LUNCH))).toEqual([
      "recorded",
      "duplicate_meal",
    ]);
  });

  test("the overview counts people and long breaks", async () => {
    await record(
      VOLUNTEER,
      scan(111, GATE, "in", minutesAgo(90)),
      scan(112, GATE, "out", minutesAgo(40)),
      scan(113, GATE, "in", minutesAgo(5), PERSON_B),
    );
    const overview = await db.call(ADMIN, "admin_overview");
    expect(overview).toMatchObject({ registered: 3, arrived: 2, inside: 1, outside: 1 });
    expect(overview.long_breaks).toMatchObject([{ full_name: "Asha Singh", room: "Lab 1" }]);
    expect(overview.rooms).toMatchObject([
      { name: "Lab 1", allotted: 2, inside: 0, on_duty: "Coord One" },
      { name: "Lab 2", allotted: 1, inside: 1 },
    ]);
  });

  test("gate search shows no contact details and needs an active duty", async () => {
    const [row] = await db.call(VOLUNTEER, "find_participant", "bin");
    expect(Object.keys(row).sort()).toEqual(["college", "full_name", "id", "team"]);
    await db.setup(`update duty_shifts set checked_in_at = null where id = '${SHIFT_GATE}'`);
    await expect(db.call(VOLUNTEER, "find_participant", "bin")).rejects.toThrow("Check in");
  });

  test("a bad room plan is rejected and the old plan survives", async () => {
    const plan = (a: string, b: string) => [
      { team_id: TEAM_A, room_id: a },
      { team_id: TEAM_B, room_id: b },
    ];
    await expect(db.call(ADMIN, "apply_room_plan", plan(ROOM_1, ROOM_1))).rejects.toThrow(
      "over capacity",
    );
    expect(
      await db.rows("select 1 from room_allocations where room_id = $1", [ROOM_2]),
    ).toHaveLength(1);

    await db.call(COORD_1, "start_rest", PERSON_A);
    await expect(db.call(ADMIN, "apply_room_plan", plan(ROOM_2, ROOM_1))).rejects.toThrow(
      "resting",
    );
    expect(await db.call(ADMIN, "apply_room_plan", plan(ROOM_1, ROOM_2))).toBe(2);
  });
});

describe("help, judging and the shared feed", () => {
  const ask = (user: string, team: string, emergency = false) =>
    db.as(
      user,
      "insert into help_tickets (team_id, message, is_emergency) values ($1, 'Wi-Fi is down', $2)",
      [team, emergency],
    );

  test("an emergency reaches the room's coordinator and all admins", async () => {
    await ask(PLAYER_A, TEAM_A, true);
    expect(await db.alerts(COORD_1)).toEqual(["Emergency"]);
    expect(await db.alerts(ADMIN)).toEqual(["Emergency"]);
    expect(await db.alerts(COORD_2)).toEqual([]);
  });

  test("the room's coordinator can resolve a request, others cannot", async () => {
    await ask(PLAYER_A, TEAM_A);
    const resolve = (user: string) =>
      db.as(user, "update help_tickets set status = 'resolved' returning id");
    expect(await resolve(COORD_2)).toEqual([]);
    expect(await resolve(PLAYER_A)).toEqual([]);
    expect(await resolve(COORD_1)).toHaveLength(1);
    expect(await db.call(ADMIN, "help_desk")).toEqual([]);
  });

  test("a team can have 5 open requests, but emergencies always go through", async () => {
    for (let i = 0; i < 5; i++) await ask(PLAYER_A, TEAM_A);
    await expect(ask(PLAYER_A2, TEAM_A)).rejects.toThrow("5 open requests");
    await ask(PLAYER_A2, TEAM_A, true);
  });

  test("submissions lock at the deadline", async () => {
    const edit = () => db.as(PLAYER_A, "update submissions set title = 'New' returning 1 as ok");
    expect(await edit()).toHaveLength(1);
    await db.setup("update event_settings set submissions_close_at = now() - interval '1 minute'");
    expect(await edit()).toEqual([]);
  });

  test("saving a project twice updates it, and only for the own team", async () => {
    const save = (team: string, title: string) =>
      db.as(
        PLAYER_A,
        `insert into submissions (team_id, title, repo_url) values ($1, $2, 'https://x.test')
        on conflict (team_id) do update set team_id = excluded.team_id, title = excluded.title`,
        [team, title],
      );
    await save(TEAM_A, "Better title");
    expect(await db.as(PLAYER_A, "select title from submissions")).toEqual([
      { title: "Better title" },
    ]);
    await expect(save(TEAM_B, "Hacked")).rejects.toThrow("row-level security");
    expect(
      await db
        .as(PLAYER_A, `update submissions set team_id = '${TEAM_B}' returning 1`)
        .catch(() => []),
    ).toEqual([]);
  });

  test("a submission link must be https, so it cannot run code when clicked", async () => {
    await expect(
      db.as(PLAYER_A, "update submissions set repo_url = 'javascript:alert(1)'"),
    ).rejects.toThrow("check constraint");
  });

  const full = { Innovation: 8, Execution: 7, Impact: 6, Presentation: 9 };
  test("judges score only assigned teams, completely, while judging is open", async () => {
    const teams = (await db.call(JUDGE, "my_judging")).teams;
    expect(teams.map((t: { team: string }) => t.team)).toEqual(["Alpha"]);
    await db.call(JUDGE, "save_scores", TEAM_A, full);
    await expect(db.call(JUDGE, "save_scores", TEAM_B, full)).rejects.toThrow("not assigned");
    await expect(db.call(JUDGE, "save_scores", TEAM_A, { Innovation: 8 })).rejects.toThrow(
      "every criterion",
    );
    await expect(db.call(JUDGE, "save_scores", TEAM_A, { ...full, Impact: 11 })).rejects.toThrow(
      "check constraint",
    );
    await db.setup("update event_settings set judging_open = false");
    await expect(db.call(JUDGE, "save_scores", TEAM_A, full)).rejects.toThrow("closed");
    expect(await db.call(ADMIN, "judging_results")).toMatchObject([
      { team: "Alpha", scored: 1, average: 30 },
      { team: "Beta", scored: 0, average: null },
    ]);
  });

  test("judges are shared out equally, and locked once scoring starts", async () => {
    await db.setup(`insert into staff values ('j2@x.test', 'Judge Two', 'judge'), ('j3@x.test', 'Judge Three', 'judge');
      insert into auth.users values ('${id(94)}', 'j2@x.test', now()), ('${id(95)}', 'j3@x.test', now());
      insert into teams (name) select 'T' || n from generate_series(1, 7) n;
      insert into submissions (team_id, title, repo_url) select id, 'x', 'https://x' from teams where name like 'T%'`);
    expect(await db.call(ADMIN, "assign_judges", 2)).toBe(18);
    expect(
      await db.rows("select count(*)::int as n from judge_assignments group by judge_id"),
    ).toEqual([{ n: 6 }, { n: 6 }, { n: 6 }]);
    await db.setup(`insert into scores values ('${TEAM_A}', '${JUDGE}', 'Impact', 5)`);
    await expect(db.call(ADMIN, "assign_judges", 1)).rejects.toThrow("already started");
  });

  test("the shared feed holds the event and news, but no personal data", async () => {
    await db.as(ADMIN, "insert into announcements (title, body) values ('Lunch', 'Block B')");
    await db.call(COORD_1, "start_rest", PERSON_A);
    await db.call(COORD_1, "alarm_team", await db.openRest(PERSON_A));
    const feed = await db.call(null, "public_feed");
    expect(feed.announcements).toMatchObject([{ title: "Lunch" }]);
    expect(feed.next_check_seconds).toBe(90);
    expect(JSON.stringify(feed)).not.toMatch(/Asha|Aman|Coord|x\.test/);
  });
});
