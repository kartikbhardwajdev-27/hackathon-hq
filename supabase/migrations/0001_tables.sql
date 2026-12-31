-- Core tables

create extension if not exists btree_gist;

-- "coordinator" covers mentors, teachers and room in-charges.
create type app_role as enum ('participant', 'volunteer', 'judge', 'coordinator', 'admin');
create type checkpoint_kind as enum ('gate', 'room', 'meal');
create type scan_direction as enum ('in', 'out');
create type schedule_kind as enum ('ceremony', 'hacking', 'break', 'meal', 'judging');
create type ticket_status as enum ('open', 'assigned', 'resolved');

create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  role app_role not null default 'participant'
);

create table teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  track text
);

-- A participant exists from import time. user_id is filled in at first login.
create table participants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  team_id uuid references teams (id) on delete set null,
  full_name text not null,
  email text not null unique,
  phone text,
  college text
);
create index participants_team_idx on participants (team_id);

create table rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  building text,
  capacity int not null check (capacity > 0),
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
  name text not null unique,
  kind checkpoint_kind not null,
  room_id uuid references rooms (id) on delete set null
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
create index scans_latest_idx on scans (participant_id, scanned_at desc);
create unique index scans_one_meal_each on scans (checkpoint_id, participant_id)
  where kind = 'meal';

create table schedule_items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind schedule_kind not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  check (ends_at > starts_at)
);

create table announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table help_tickets (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams (id) on delete cascade,
  message text not null,
  is_emergency boolean not null default false,
  status ticket_status not null default 'open',
  assigned_to uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table submissions (
  team_id uuid primary key references teams (id) on delete cascade,
  repo_url text not null,
  demo_url text,
  submitted_at timestamptz not null default now()
);

create table scores (
  team_id uuid not null references submissions (team_id) on delete cascade,
  judge_id uuid not null references auth.users (id) on delete cascade,
  criterion text not null,
  points int not null check (points between 0 and 10),
  primary key (team_id, judge_id, criterion)
);

-- A judge sees and scores only the teams assigned here.
create table judge_assignments (
  judge_id uuid not null references auth.users (id) on delete cascade,
  team_id uuid not null references teams (id) on delete cascade,
  primary key (judge_id, team_id)
);

-- One row. Organisers can change every rule without a code change.
create table event_settings (
  id boolean primary key default true check (id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  submissions_close_at timestamptz not null,
  first_rest_after interval not null default '3 hours',
  max_rest interval not null default '2 hours',
  rest_gap interval not null default '3 hours',
  rest_warning interval not null default '15 minutes',
  escalate_after interval not null default '15 minutes',
  feed_seconds int not null default 60 check (feed_seconds between 15 and 600),
  min_team_awake int not null default 0 check (min_team_awake >= 0),
  check (ends_at > starts_at)
);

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
  handover_note text,
  offered_to uuid references profiles (id) on delete set null,
  reminded_at timestamptz,
  missed_alert_at timestamptz,
  check (ends_at > starts_at),
  check (num_nonnulls(room_id, checkpoint_id) = 1),
  -- Nobody can be on two duties at once.
  exclude using gist (user_id with =, tstzrange(starts_at, ends_at) with &&)
);
create index duty_shifts_room_idx on duty_shifts (room_id, starts_at);

create table rests (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references participants (id) on delete cascade,
  room_id uuid not null references rooms (id) on delete restrict,
  started_at timestamptz not null default now(),
  due_at timestamptz not null,
  ended_at timestamptz,
  started_by uuid references auth.users (id) on delete set null,
  ended_by uuid references auth.users (id) on delete set null,
  override_reason text, -- set only when a rule was bypassed, such as illness
  warned_at timestamptz,
  overdue_at timestamptz,
  alarmed_at timestamptz,
  escalated_at timestamptz
);
create unique index rests_one_open_each on rests (participant_id) where ended_at is null;
create index rests_room_idx on rests (room_id) where ended_at is null;

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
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
