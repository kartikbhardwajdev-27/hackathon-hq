# Hackathon HQ

A PWA to run CodeZen's February 2027 hackathon: registration, QR passes, attendance, room allotment, timers, breaks, rest periods, duty rotation, announcements, help desk and judging. Designed for **1500+ participants**, with a load target of 2000.

**Status:** architecture stage. The database schema and core logic are in place. The screens are placeholders.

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
    RT["<b>Live alerts</b><br/>shared and personal channels"]
    RULES --> DB
    CRON --> DB
    DB --> RT
  end

  RT -.->|"announcements, rest alarms, duty reminders"| APP
```

| Layer | Choice | Why |
|---|---|---|
| App | Next.js PWA, TypeScript | One codebase for phones and laptops, no app store |
| Hosting | Vercel | Static screens come from a CDN, API routes scale out |
| Database | Supabase Postgres | Relational data, with access rules enforced in the database |
| Login | Supabase Auth | Five roles: participant, volunteer, judge, coordinator, admin |
| Live updates | Supabase Realtime | Pushes announcements without polling |

## Modules

| Module | What it does | Code | Phase |
|---|---|---|---|
| Registration and teams | Import participants, group them into teams | `app/(participant)/team`, `supabase/migrations` | 1 |
| QR passes | Signed QR that a scanner can verify without internet | `modules/passes` | 1 |
| Attendance | Gate, room and meal scans, both in and out | `modules/attendance`, `app/api/scans/sync` | 1 |
| Room allotment | Fits whole teams into rooms by capacity | `modules/rooms`, `app/api/rooms/allocate` | 1 |
| Time and breaks | Event timer, schedule, list of people outside for too long | `modules/schedule`, `app/api/time` | 1 |
| Rest periods | 2-hour limit, gap between rests, overdue alerts, team alarm | `modules/rests`, `supabase/migrations/0004_rest_and_duty.sql` | 1 |
| Duty rotation | Fair rota, check-in, handover, swaps | `modules/duty`, `app/api/duty/generate` | 1 |
| Announcements | Instant message to every open app | `app/api/announcements` | 1 |
| Organiser dashboard | Headcount, rooms, open issues | `app/(admin)/admin` | 1 |
| Help desk | Teams raise a ticket, their room's coordinator picks it up. Emergencies also alert admins | `app/(participant)/help` | 2 |
| Submissions and judging | Project links, scores, ranking | `modules/judging`, `app/(judge)/judging` | 2 |
| Certificates | Generated from attendance records | not started | 3 |

## Main flows

**Entry**
1. The participant shows the QR pass on their phone, or a printout.
2. The volunteer's app checks the signature on the device.
3. The scan is saved on the device, then synced in a batch to `/api/scans/sync`.
4. Postgres ignores a scan it already has, so retries are safe.

**Rooms**
1. An admin enters rooms and capacities, then runs the allotment.
2. `modules/rooms/allocate.ts` places the largest teams first and never splits a team.
3. Postgres checks every capacity again and saves the whole plan, or none of it.

**Breaks**
1. Scanning out at a gate starts the break. Scanning in ends it.
2. The `participants_outside` view shows who is outside and for how long.

**Rest**
1. The coordinator on duty in the room logs the rest. The database checks the first-rest time, the gap and the room.
2. The student gets a reminder at 1h45.
3. At 2 hours the coordinator is notified and presses the alarm, which rings the whole team.
4. If it is still open 15 minutes later, the admins are told.

**Duty rotation**
1. An admin generates a rota with equal hours and guaranteed breaks.
2. A coordinator checks in and gains access to that room only.
3. They can hand over only after the replacement has checked in. Their access then ends.
4. If nobody checks in within 10 minutes, the admins are told.

**Timer**
1. The server stores only start and end times.
2. Each phone corrects its clock once using `/api/time`, then counts down by itself.

## Handling 1500+ participants

| Risk | Design answer |
|---|---|
| Everyone arrives in the same hour | 10 scanners at about 6 seconds per scan clear 1500 people in about 15 minutes |
| Campus Wi-Fi fails at the gate | Scanning works offline and syncs later |
| Campus Wi-Fi gives everyone one IP address, so login limits block people | Participants log in before event day, and the per-IP limits are raised in Supabase |
| 1500 open live connections | Supabase Pro allows 10,000. The free plan allows only 200 |
| An announcement reaches 2000 phones at once | One shared channel, with sends spaced 2 seconds apart |
| A timer update every second for everyone | Never sent. Phones count down locally |
| The same meal claimed twice | A unique index in Postgres allows one meal scan per person |

Working, limits and the load test plan: [docs/scaling.md](docs/scaling.md).

## Who can access what

| Role | Can see | Can do |
|---|---|---|
| Admin | Everyone and everything | Manage the event. Cannot edit past rests, scans, scores or history |
| Coordinator, mentor, teacher | The room they are on duty in, only during that duty | Log rests, ring the alarm, handle tickets, hand over |
| Volunteer | Their own shifts and checkpoint | Scan passes, search a name at the gate |
| Judge | The teams assigned to them | Score those teams |
| Participant | Their own team | Submit, ask for help, see their own rest |

- These rules are enforced by the database on every request, so changing the app or calling the API directly does not bypass them.
- The pass-signing private key stays on the server. The QR holds only an ID and a signature.
- Role, duty, room and settings changes are written to `audit_log`.

Risks we planned for, and decisions still open: [docs/blind-spots.md](docs/blind-spots.md).

## Folder structure

```
app/          screens by role, and API routes
modules/      core logic, independent of the UI
lib/          Supabase clients
public/       service worker
supabase/     database migrations
tests/        unit, database and load tests
docs/         scaling and blind spots
```

## Run locally

```bash
npm install
cp .env.example .env.local   # add your Supabase keys
npm run dev
npm test
```

## Plan to event day

| When | Goal |
|---|---|
| Early January | Login, participant import, QR passes, scanner |
| Mid January | Rooms, rests, duty rotation, schedule, timer, announcements, dashboard |
| Late January | Help desk, judging, push notifications, security review, load test with 2000 simulated users |
| Early February | Trial run on campus Wi-Fi with real volunteers, then freeze features |
