// Runs the real migrations in an in-memory Postgres, with small stand-ins for
// the parts Supabase normally provides. No Docker needed.
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

export const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

export const ADMIN = id(1);
export const VOLUNTEER = id(2);
export const COORD_1 = id(3);
export const COORD_2 = id(4);
export const JUDGE = id(5);
export const PLAYER_A = id(6);
export const PLAYER_A2 = id(7);
export const PLAYER_B = id(8);
export const TEAM_A = id(11);
export const TEAM_B = id(12);
export const ROOM_1 = id(21);
export const ROOM_2 = id(22);
export const GATE = id(31);
export const LUNCH = id(32);
export const PERSON_A = id(41);
export const PERSON_A2 = id(42);
export const PERSON_B = id(43);
export const SHIFT_1 = id(51);
export const SHIFT_2 = id(52);
export const SHIFT_GATE = id(53);
export const SHIFT_LUNCH = id(54);
export const SHIFT_NEXT = id(55);

export const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

let template: Promise<Blob | File> | undefined;

export class TestDatabase {
  private constructor(private db: PGlite) {}

  /** A fresh copy of a prepared database, so every test starts from the same state. */
  static async create() {
    template ??= TestDatabase.prepare();
    const db = new PGlite({ loadDataDir: await template, extensions: { btree_gist } });
    await db.exec("set search_path = public, extensions");
    return new TestDatabase(db);
  }

  private static async prepare() {
    const db = new PGlite({ extensions: { btree_gist } });
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth; create schema realtime; create schema extensions;
      set search_path = public, extensions;
      grant usage on schema auth, realtime to anon, authenticated;
      create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
      create table realtime.messages (payload jsonb, event text, topic text,
        extension text default 'broadcast');
      alter table realtime.messages enable row level security;
      grant select on realtime.messages to authenticated;
      create function realtime.topic() returns text language sql stable as
        $$ select current_setting('app.topic', true) $$;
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
    await new TestDatabase(db).seed();
    return db.dumpDataDir("none");
  }

  /** Runs SQL with full rights, for setting up a situation. */
  async setup(sql: string) {
    await this.db.exec(sql);
  }

  async rows<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
    return (await this.db.query<T>(sql, params)).rows;
  }

  /** Runs SQL the way the app does for this person. A null user is a visitor. */
  async as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = []) {
    await this.db.exec(
      `set role ${user ? "authenticated" : "anon"}; set app.uid = '${user ?? ""}'`,
    );
    try {
      return (await this.db.query<T>(sql, params)).rows;
    } finally {
      await this.db.exec("reset role; reset app.uid");
    }
  }

  /** Calls a function and returns its single value. */
  // biome-ignore lint/suspicious/noExplicitAny: results are checked by the assertions
  async call(user: string | null, name: string, ...args: unknown[]): Promise<any> {
    const values = args.map((arg) =>
      typeof arg === "object" && arg !== null ? JSON.stringify(arg) : arg,
    );
    const slots = values.map((_, i) => `$${i + 1}`).join(", ");
    const [row] = await this.as<{ value: unknown }>(
      user,
      `select ${name}(${slots}) as value`,
      values,
    );
    return row.value;
  }

  close() {
    return this.db.close();
  }

  minuteCheck() {
    return this.setup("select private.run_minute_checks()");
  }

  /** Moves every rest into the past, as if the hours had gone by. */
  ageRests(hours: number) {
    return this.setup(`update rests set started_at = started_at - interval '${hours} hours',
      due_at = due_at - interval '${hours} hours', ended_at = ended_at - interval '${hours} hours'`);
  }

  async openRest(person: string) {
    const [rest] = await this.rows<{ id: string }>(
      "select id from rests where participant_id = $1 and ended_at is null",
      [person],
    );
    return rest.id;
  }

  async alerts(user: string) {
    const rows = await this.rows<{ title: string }>(
      "select title from notifications where user_id = $1 order by created_at, title",
      [user],
    );
    return rows.map((row) => row.title);
  }

  private seed() {
    return this.setup(`
      insert into event_settings (starts_at, ends_at, submissions_close_at, judging_open) values
        (now() - interval '10 hours', now() + interval '14 hours', now() + interval '12 hours', true);
      insert into staff (email, full_name, role) values
        ('admin@x.test', 'Admin', 'admin'), ('v@x.test', 'Vol', 'volunteer'),
        ('c1@x.test', 'Coord One', 'coordinator'), ('c2@x.test', 'Coord Two', 'coordinator'),
        ('j@x.test', 'Judge', 'judge');
      insert into teams (id, name) values ('${TEAM_A}', 'Alpha'), ('${TEAM_B}', 'Beta');
      insert into participants (id, team_id, full_name, email, phone) values
        ('${PERSON_A}', '${TEAM_A}', 'Asha Singh', 'a@x.test', '111'),
        ('${PERSON_A2}', '${TEAM_A}', 'Aman Gill', 'a2@x.test', '222'),
        ('${PERSON_B}', '${TEAM_B}', 'Bina Rao', 'b@x.test', '333');
      insert into auth.users values
        ('${ADMIN}', 'admin@x.test', now()), ('${VOLUNTEER}', 'v@x.test', now()),
        ('${COORD_1}', 'c1@x.test', now()), ('${COORD_2}', 'c2@x.test', now()),
        ('${JUDGE}', 'j@x.test', now()), ('${PLAYER_A}', 'A@x.test', now()),
        ('${PLAYER_A2}', 'a2@x.test', now()), ('${PLAYER_B}', 'b@x.test', now());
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
      insert into submissions (team_id, title, repo_url) values
        ('${TEAM_A}', 'App A', 'https://x.test/a'), ('${TEAM_B}', 'App B', 'https://x.test/b');
      insert into judge_assignments values ('${JUDGE}', '${TEAM_A}');
    `);
  }
}
