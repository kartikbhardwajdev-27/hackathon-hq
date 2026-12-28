# Hackathon HQ

A PWA to run CodeZen's February 2027 hackathon: registration, QR passes, attendance, room allotment, timers, breaks, announcements, help desk and judging. Designed for **1500+ participants**, with a load target of 2000.

**Status:** architecture stage. The database schema and core logic are in place. The screens are placeholders.

## Architecture

```mermaid
flowchart TB
  subgraph Clients["PWA clients (Next.js)"]
    P["Participant<br/>pass, team, schedule, help"]
    V["Volunteer<br/>QR scanner"]
    J["Judge<br/>scoring"]
    A["Organiser<br/>dashboard, rooms, announcements"]
  end

  subgraph Offline["On the device"]
    SW["Service worker<br/>cached screens"]
    Q["Offline scan queue<br/>IndexedDB"]
  end

  subgraph Vercel["Vercel"]
    CDN["CDN<br/>static screens"]
    API["API routes<br/>scans, rooms, announcements, time"]
    M["Domain modules<br/>passes, attendance, rooms, schedule, judging"]
  end

  subgraph Supabase["Supabase"]
    AUTH["Auth<br/>login and roles"]
    DB[("Postgres<br/>tables, row security, functions")]
    RT["Realtime<br/>one shared live channel"]
  end

  P --> CDN
  V --> CDN
  J --> CDN
  A --> CDN
  P --- SW
  V --> Q
  Q -->|"batch sync"| API
  P --> AUTH
  V --> AUTH
  A --> API
  J -->|"scores"| DB
  P -->|"own data only"| DB
  API --> M
  M --> DB
  DB -->|"announcement or schedule change"| RT
  RT --> P
  RT --> V
  RT --> A
```

| Layer | Choice | Why |
|---|---|---|
| App | Next.js PWA, TypeScript | One codebase for phones and laptops, no app store |
| Hosting | Vercel | Static screens come from a CDN, API routes scale out |
| Database | Supabase Postgres | Relational data, with access rules enforced in the database |
| Login | Supabase Auth | Four roles: participant, volunteer, judge, admin |
| Live updates | Supabase Realtime | Pushes announcements without polling |

## Modules

| Module | What it does | Code | Phase |
|---|---|---|---|
| Registration and teams | Import participants, group them into teams | `app/(participant)/team`, `supabase/migrations` | 1 |
| QR passes | Signed QR that a scanner can verify without internet | `modules/passes` | 1 |
| Attendance | Gate, room and meal scans, both in and out | `modules/attendance`, `app/api/scans/sync` | 1 |
| Room allotment | Fits whole teams into rooms by capacity | `modules/rooms`, `app/api/rooms/allocate` | 1 |
| Time and breaks | Event timer, schedule, list of people outside for too long | `modules/schedule`, `app/api/time` | 1 |
| Announcements | Instant message to every open app | `app/api/announcements` | 1 |
| Organiser dashboard | Headcount, rooms, open issues | `app/(admin)/admin` | 1 |
| Help desk | Teams raise a ticket, a volunteer picks it up | `app/(participant)/help` | 2 |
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

## Security

- Row-level security on every table. Participants see only their own team's data.
- Volunteers can scan, judges can score, and only admins can change rooms, the schedule or announcements.
- The pass-signing private key stays on the server. Scanners hold only the public key.
- The QR contains an ID and a signature, with no name, phone number or email.
- Room changes and announcements are written to `audit_log`.

## Folder structure

```
app/          screens by role, and API routes
modules/      core logic, independent of the UI
lib/          Supabase clients
public/       service worker
supabase/     database migrations
tests/        unit, database and load tests
docs/         scaling notes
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
| Mid January | Rooms, schedule, timer, announcements, dashboard |
| Late January | Help desk, judging, load test with 2000 simulated users |
| Early February | Trial run on campus Wi-Fi with real volunteers, then freeze features |
