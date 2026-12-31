# Blind spots and how we handle them

- **Rule built:** enforced in the database and covered by tests. Its screen may still be a placeholder.
- **To build:** designed, not coded yet.
- **Decide:** the organisers must choose.

## Access and hacking

| What could go wrong | Answer | Status |
|---|---|---|
| A participant edits the app or calls the API directly | Rules live in the database, not the screens. Every table is closed by default | Rule built |
| Someone makes themselves admin | New logins are always participants. Only an admin can change a role, and it is logged | Rule built |
| Someone registers with another person's email | A login is linked to a registration only after the email is confirmed | Rule built |
| A coordinator looks at other rooms, or at their old room after duty | Access is limited to the room on duty and ends at handover, or 1 hour after the shift | Rule built |
| A volunteer copies everyone's phone numbers | Volunteers cannot read the participant list. Search shows name, team and college, 10 results at most | Rule built |
| A judge scores a friend's team | Judges see only the teams an admin assigns | Rule built |
| An admin quietly changes records | Admins can read rests, scans, scores and history, but not edit them in the app | Rule built |
| An admin's phone or password is stolen | Two-step login for admins and coordinators, and very few admin accounts | To build |
| The Supabase secret key leaks | Never put it in the app or on GitHub. The app does not use it today | Team rule |
| A fake or edited QR | Passes are signed | Rule built |
| A friend uses a screenshot of someone's pass | The scanner shows name and photo, and warns if that person is already inside | To build |

No system is impossible to hack. These rules block the likely attacks, and a security review is planned before the event.

## Rest

| What could go wrong | Answer | Status |
|---|---|---|
| Rest goes beyond 2 hours | The student's open app warns at 1h45. At 2h the coordinator is alerted instantly | Rule built |
| The coordinator ignores the alert | Admins are alerted 15 minutes later | Rule built |
| Nobody is on duty in that room | The alert goes straight to admins | Rule built |
| The coordinator changes during someone's rest | The rest stays with the room, so the next coordinator sees it | Rule built |
| A student ends a rest and starts again | A gap (3 hours by default) counts from the end of the last rest | Rule built |
| A student is ill but not yet allowed to rest | The coordinator can override with a written reason. Never refuse a sick student | Rule built |
| Teammates see a medical reason | Only that student, the room's coordinator and admins can see it | Rule built |
| The student left campus but is marked as resting | Rest is refused if they are scanned out | Rule built |
| The whole team sleeps at once | Optional rule: keep at least N teammates awake. Off by default | Decide |
| A phone is locked, so the alarm is silent | Web push notifications. iPhones need the app added to the Home Screen first | To build |
| A coordinator forgets to log a rest | Student and coordinator both see the running timer. Hourly room check | To build |
| Wi-Fi fails in a room | Paper rest sheet, entered later by an admin | To build |

## Duty rotation

| What could go wrong | Answer | Status |
|---|---|---|
| A coordinator does not turn up | Reminder 15 minutes before. Admins alerted 10 minutes after the start | Rule built |
| A room is left empty at shift change | Handover is blocked until the replacement checks in | Rule built |
| The next person does not know what is happening | A handover note, plus the room's open rests and tickets | Rule built |
| One person is given two rooms at once | The database refuses it | Rule built |
| Someone cannot do a shift | Swap with a colleague, who must accept. Admins are told | Rule built |
| The rota is unfair or gives no sleep | The generator shares hours equally and guarantees a break | Rule built |
| There are not enough coordinators | The generator lists every slot it cannot fill | Rule built |
| Someone checks in from home | Scan a QR fixed inside the room to check in | To build |

**Staff needed:** with 4 hours on and 4 hours off, each room needs 2 coordinators. 38 rooms need **76**. With fewer people, use bigger rooms or more teams per room.

## Safety and event day

| What could go wrong | Answer | Status |
|---|---|---|
| A medical emergency | An emergency ticket alerts the room's coordinator and all admins | Rule built |
| Fire or evacuation | List of who is inside, by room, with an offline copy | To build |
| Harassment complaint | Private report that goes to named admins only, not the room | To build |
| Students under 18, or leaving at night | Guardian contact and an exit rule | Decide |
| Separate sleeping areas | Assign rest areas with staff of the right gender | Decide |
| Food allergies | Collected at registration, shown to the food team only | To build |
| Late submissions | Locked by the server's clock at the deadline | Rule built |
| Personal data kept forever | Consent at registration. Delete phones and emails after the event | To build |
| The free plan runs out during the event | Usage is checked against `docs/scaling.md`, phones can be slowed down, and paper backups are ready | Rule built |
| The free project pauses, or data is lost | Use it weekly. Export the database before and during the event | Team rule |
| Supabase or internet is down | Printed room lists, duty rota and rest sheets | Team rule |

## Decisions for the head

1. Is the first rest allowed only after 3 hours? We assumed yes.
2. How long is the gap between rests? We assumed 3 hours.
3. Must someone in each team stay awake?
4. How many coordinators are available, and how long is a shift? We assumed 4 hours.
5. If the load test fails on free plans, do we cut features or pay for one month of Supabase Pro?
6. What are the rules for minors, leaving at night and sleeping areas?

The first three are settings in `event_settings`, so changing them needs no new code.

## Extra features worth adding

Certificates from attendance, mentor booking, lost and found, team-finder for solo participants, meal counts for the caterer, live leaderboard, feedback form, and a final report for the college.
