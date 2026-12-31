# Hackathon HQ

A PWA to run CodeZen's February 2027 hackathon: registration, QR passes, attendance, room allotment, timers, breaks, rest periods, duty rotation, announcements, help desk and judging. Designed for **1500+ participants**, with a load target of 2000, on the **free plans** of Supabase and Vercel.

**Status:** built and tested. Next: the load test on the free online plans, and a trial run on campus.

| Start here | |
|---|---|
| [docs/setup.md](docs/setup.md) | Create the project, Google sign-in, going online, event checklist |
| [docs/load-testing.md](docs/load-testing.md) | Demo data, tests and load tests |
| [docs/scaling.md](docs/scaling.md) | How 1500+ people fit on free plans |
| [docs/blind-spots.md](docs/blind-spots.md) | Risks, and decisions for the organisers |

## Architecture

```mermaid
flowchart TB
  A["<b>Admin</b><br/>sees everyone"]
  C["<b>Coordinator / mentor</b><br/>own room, on duty only"]
  V["<b>Volunteer</b><br/>own checkpoint only"]
  J["<b>Judge</b><br/>assigned teams only"]
  P["<b>Participant</b><br/>own team only"]

  APP["<b>Hackathon HQ app (PWA)</b><br/>Next.js on Vercel, one set of screens per role"]

  A -->|"rooms, rota, announcements"| APP
  C -->|"rests, alarm, handover"| APP
  V -->|"scans QR passes"| APP
  J -->|"scores"| APP
  P -->|"pass, schedule, help"| APP

  subgraph Features["What the system does"]
    direction LR
    F1["<b>Attendance</b><br/>signed QR, works offline"]
    F2["<b>Rooms</b><br/>allotment by capacity"]
    F3["<b>Rests</b><br/>2-hour limit, gap, override"]
    F4["<b>Duty rotation</b><br/>rota, check-in, handover"]
    F5["<b>Event</b><br/>timer, schedule, help, judging"]
  end

  APP --> Features
  Features --> RULES

  subgraph Supabase["Supabase"]
    RULES["<b>Login and access rules</b><br/>every request is checked by role"]
    DB[("<b>Postgres database</b>")]
    CRON["<b>Check every minute</b><br/>overdue rests, missed duty"]
    RT["<b>Live alerts</b><br/>staff only, under 200 connections"]
    RULES --> DB
    CRON --> DB
    DB --> RT
  end

  FEED["<b>Shared feed</b><br/>one copy on Vercel for 1500+ phones"]
  DB -->|"asked about twice a minute"| FEED
  RT -.->|"instant: overdue rests, duty, emergencies"| APP
  FEED -.->|"every 90 seconds: announcements, schedule, team alarms"| APP
```

| Layer | Choice | Why |
|---|---|---|
| App | Next.js, TypeScript, Tailwind CSS | One installable web app for phones and laptops |
| Hosting | Vercel | Every screen is a static file from a CDN. Only a few small API routes run code |
| Database | Supabase Postgres | The app talks to it directly, and the database checks every request |
| Login | Supabase Auth with Google | No paid email needed. The role comes from the staff list, never from the user |
| Staff alerts | Supabase Realtime | Instant, for about 100 staff. The free plan allows 200 connections |
| Participant updates | Shared feed on Vercel's CDN | 1500+ phones cost Supabase about 2 requests a minute |

## What each role can do

| Role | Screens |
|---|---|
| Participant | Now (room, news, schedule), Pass, Team and project submission, Rest, Help |
| Volunteer | Scan by camera or name, Duty |
| Coordinator, mentor, teacher | My room (rests, alarms, who is outside, help requests), Duty with check-in, handover and swaps |
| Judge | Assigned projects and scoring |
| Admin | Overview, People and staff, Printed badges, Rooms, Duty rota, Help desk, Announcements, Schedule, Judging and results, Scan, Settings |

## Main flows

**Entry**
1. The participant shows the QR pass on their phone, or a printout.
2. The volunteer's app checks the signature on the device.
3. The scan is saved on the device, then sent to the database in batches.
4. Postgres ignores a scan it already has, so retries are safe.

**Rooms**
1. An admin enters rooms and capacities, then runs the allotment.
2. `modules/rooms/allocate.ts` places the largest teams first and never splits a team. Teams that already have a room keep it.
3. The admin sees the result before saving it.
4. Postgres checks every capacity again and saves the whole plan, or none of it.

**Breaks**
1. Scanning out at a gate starts the break. Scanning in ends it.
2. The room screen and the overview show who is outside, for how long, and who is over the break limit.

**Rest**
1. The coordinator on duty in the room logs the rest. The database checks the first-rest time, the gap and the room.
2. The student's open app counts down by itself and reminds them at 1h45.
3. At 2 hours the coordinator is notified instantly and presses the alarm. Teammates' open apps ring within about 2 minutes.
4. If it is still open 15 minutes later, the admins are told.

**Duty rotation**
1. An admin generates a rota with equal hours and guaranteed breaks.
2. A coordinator checks in and gains access to that room only.
3. They can hand over only after the replacement has checked in. Their access then ends.
4. If nobody checks in within 10 minutes, the admins are told.

**Timer**
1. The server stores only start and end times.
2. Each phone corrects its clock once using `/api/time`, then counts down by itself.

## Handling 1500+ participants on free plans

| Risk | Design answer |
|---|---|
| Everyone arrives in the same hour | 10 scanners at about 6 seconds per scan clear 1500 people in about 15 minutes |
| Campus Wi-Fi fails at the gate | Scanning works offline and syncs later |
| Campus Wi-Fi gives everyone one IP address, so login limits block people | Everyone logs in with Google before event day and stays logged in |
| The free plan allows only 200 live connections | Only staff connect live. Participants read a shared feed |
| 1500 phones checking for updates | Vercel's CDN answers them, and phones check only while on screen |
| Vercel's free limit of 1,000,000 requests a month | About 500,000 expected. Admins can slow the checks during the event |
| No automatic backups on the free plan | Export before the event and every 3 hours during it |
| A timer update every second for everyone | Never sent. Phones count down locally |
| The same meal claimed twice | A unique index in Postgres allows one meal scan per person |

Working, limits and the load test plan: [docs/scaling.md](docs/scaling.md).

## Who can access what

| Role | Can see | Can do |
|---|---|---|
| Admin | Everyone and everything | Manage the event. Cannot edit past rests, scans, scores or history |
| Coordinator, mentor, teacher | The room they are on duty in, only during that duty | Log rests, ring the alarm, handle tickets, hand over |
| Volunteer | Their own shifts and checkpoint | Scan passes, and search a name while on duty |
| Judge | The teams assigned to them | Score those teams |
| Participant | Their own team | Submit, ask for help, see their own rest |

- These rules are enforced by the database on every request, so changing the app or calling the API directly does not bypass them.
- The pass-signing private key stays on the server. The QR holds only an ID and a signature.
- Role, duty, room and settings changes are written to `audit_log`.

Risks we planned for, and decisions still open: [docs/blind-spots.md](docs/blind-spots.md).

## Folder structure

```
app/                 screens and API routes, one folder per address
components/ui/       buttons, fields, dialogs and other building blocks
components/layout/   the frame around every screen
modules/             one folder per feature: its data, logic and larger parts
lib/                 shared helpers: Supabase, errors, time, offline storage
supabase/migrations/ the whole database: tables, access rules, functions
scripts/             pass keys, demo data, load test
tests/               unit, database and browser tests
docs/                setup, scaling, load testing, blind spots
```

**Where to change what**
- A rule, such as who can do something: `supabase/migrations`. Once the project is online, add a new file instead of editing an old one.
- A screen: `app/(app)/...`, and the feature's folder in `modules`.
- Colours and type: `app/globals.css`.

## Run locally

```bash
npm install
cp .env.example .env.local   # then add your Supabase URL and publishable key
npm run keys
npm run dev
```

Run `npm run check` before every push.

## Plan to event day

| When | Goal |
|---|---|
| Early January | Test project online, Google sign-in, load test on the free plans |
| Mid January | Feedback from the organisers, push notifications for locked phones |
| Late January | Security review, second load test, import of real registrations |
| Early February | Trial run on campus Wi-Fi with real volunteers, then freeze features |
