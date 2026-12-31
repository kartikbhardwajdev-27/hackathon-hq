-- Tables, constraints and indexes. No access is given here: see 0002.

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

-- "coordinator" covers mentors, teachers and room in-charges.
create type app_role as enum ('participant', 'volunteer', 'judge', 'coordinator', 'admin');
-- Gate: in and out. Meal: once per person. Activity: a workshop or mini event.
create type checkpoint_kind as enum ('gate', 'meal', 'activity');
create type scan_direction as enum ('in', 'out');
create type schedule_kind as enum ('ceremony', 'hacking', 'break', 'meal', 'judging');
create type ticket_status as enum ('open', 'assigned', 'resolved');

-- ---------- Event ----------

-- One row. Organisers can change every rule here without a code change.
create table event_settings (
  id boolean primary key default true check (id),
  name text not null default 'CodeZen Hackathon' check (length(trim(name)) between 1 and 80),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  submissions_close_at timestamptz not null,
  first_rest_after_minutes int not null default 180 check (first_rest_after_minutes between 0 and 1440),
  max_rest_minutes int not null default 120 check (max_rest_minutes between 15 and 480),
  rest_gap_minutes int not null default 180 check (rest_gap_minutes between 0 and 1440),
  escalate_after_minutes int not null default 15 check (escalate_after_minutes between 1 and 120),
  break_limit_minutes int not null default 30 check (break_limit_minutes between 5 and 480),
  min_team_awake int not null default 0 check (min_team_awake between 0 and 10),
  feed_seconds int not null default 90 check (feed_seconds between 15 and 600),
  judging_open boolean not null default false,
  judging_criteria text[] not null default '{Innovation,Execution,Impact,Presentation}'
    check (cardinality(judging_criteria) between 1 and 10),
  check (ends_at > starts_at),
  check (submissions_close_at between starts_at and ends_at)
);

create table schedule_items (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 120),
  kind schedule_kind not null,
  location text check (length(location) <= 120),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  check (ends_at > starts_at)
);

create table announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 120),
  body text not null check (length(trim(body)) between 1 and 1000),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------- People ----------

-- One row per login. The role is set by the system, never by the user.
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  role app_role not null default 'participant'
);

-- Staff are listed by email before they log in. This list decides their role.
create table staff (
  email text primary key check (email = lower(trim(email)) and email like '%_@_%'),
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  role app_role not null check (role <> 'participant'),
  added_at timestamptz not null default now()
);

create table teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  track text check (length(track) <= 80)
);
create unique index teams_name_idx on teams (lower(name));

-- A participant exists from import time. user_id is filled in at first login.
create table participants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  team_id uuid references teams (id) on delete set null,
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  email text not null unique check (email = lower(trim(email)) and email like '%_@_%'),
  phone text check (length(phone) <= 30),
  college text check (length(college) <= 160)
);
create index participants_team_idx on participants (team_id);

-- ---------- Rooms and attendance ----------

create table rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 1 and 80),
  building text check (length(building) <= 80),
  capacity int not null check (capacity between 1 and 2000),
  is_active boolean not null default true
);

create table room_allocations (
  team_id uuid primary key references teams (id) on delete cascade,
  room_id uuid not null references rooms (id) on delete restrict,
  allocated_at timestamptz not null default now()
);
create index room_allocations_room_idx on room_allocations (room_id);

create table checkpoints (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 1 and 80),
  kind checkpoint_kind not null
);

-- id is created on the scanner, so syncing the same scan twice is harmless.
create table scans (
  id uuid primary key,
  participant_id uuid not null references participants (id) on delete cascade,
  checkpoint_id uuid not null references checkpoints (id) on delete restrict,
  kind checkpoint_kind not null,
  direction scan_direction not null default 'in',
  scanned_at timestamptz not null,
  synced_at timestamptz not null default now(),
  scanned_by uuid references auth.users (id) on delete set null
);
create index scans_gate_idx on scans (participant_id, scanned_at desc) where kind = 'gate';
create index scans_checkpoint_idx on scans (checkpoint_id);
create index scans_scanned_by_idx on scans (scanned_by);
create unique index scans_one_meal_each on scans (checkpoint_id, participant_id) where kind = 'meal';

-- ---------- Rest and duty ----------

create table rests (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references participants (id) on delete cascade,
  room_id uuid not null references rooms (id) on delete restrict,
  started_at timestamptz not null default now(),
  due_at timestamptz not null,
  ended_at timestamptz,
  started_by uuid references auth.users (id) on delete set null,
  ended_by uuid references auth.users (id) on delete set null,
  override_reason text check (length(override_reason) <= 300), -- only when a rule was bypassed
  overdue_at timestamptz,
  alarmed_at timestamptz,
  escalated_at timestamptz
);
create unique index rests_one_open_each on rests (participant_id) where ended_at is null;
create index rests_participant_idx on rests (participant_id, ended_at desc);
create index rests_open_room_idx on rests (room_id) where ended_at is null;

-- Who is in charge of which room or checkpoint, and when.
create table duty_shifts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  room_id uuid references rooms (id) on delete cascade,
  checkpoint_id uuid references checkpoints (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  checked_in_at timestamptz,
  ended_at timestamptz,
  handover_note text check (length(handover_note) <= 1000),
  offered_to uuid references profiles (id) on delete set null,
  reminded_at timestamptz,
  missed_alert_at timestamptz,
  check (ends_at > starts_at),
  check (num_nonnulls(room_id, checkpoint_id) = 1),
  constraint one_duty_at_a_time
    exclude using gist (user_id with =, tstzrange(starts_at, ends_at) with &&)
);
create index duty_shifts_room_idx on duty_shifts (room_id, starts_at);
create index duty_shifts_checkpoint_idx on duty_shifts (checkpoint_id, starts_at);
create index duty_shifts_offered_idx on duty_shifts (offered_to) where offered_to is not null;

-- ---------- Help, judging, alerts, history ----------

create table help_tickets (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams (id) on delete cascade,
  raised_by uuid default auth.uid() references auth.users (id) on delete set null,
  message text not null check (length(trim(message)) between 1 and 500),
  is_emergency boolean not null default false,
  status ticket_status not null default 'open',
  assigned_to uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index help_tickets_open_idx on help_tickets (team_id) where status <> 'resolved';

create table submissions (
  team_id uuid primary key references teams (id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 120),
  repo_url text not null check (repo_url ~ '^https://' and length(repo_url) <= 500),
  demo_url text check (demo_url ~ '^https://' and length(demo_url) <= 500),
  updated_at timestamptz not null default now()
);

create table judge_assignments (
  judge_id uuid not null references profiles (id) on delete cascade,
  team_id uuid not null references teams (id) on delete cascade,
  primary key (judge_id, team_id)
);
create index judge_assignments_team_idx on judge_assignments (team_id);

create table scores (
  team_id uuid not null references submissions (team_id) on delete cascade,
  judge_id uuid not null references profiles (id) on delete cascade,
  criterion text not null,
  points int not null check (points between 0 and 10),
  primary key (team_id, judge_id, criterion)
);
create index scores_judge_idx on scores (judge_id);

-- Alerts for staff. Participants read the shared feed instead.
create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('rest', 'duty', 'help', 'emergency')),
  title text not null,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user_idx on notifications (user_id, created_at desc);

create table audit_log (
  id bigint generated always as identity primary key,
  actor uuid,
  action text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);
