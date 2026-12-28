-- Core tables

create type app_role as enum ('participant', 'volunteer', 'judge', 'admin');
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

create table audit_log (
  id bigint generated always as identity primary key,
  actor uuid,
  action text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);
