# 1500+ participants on free plans

Rule from the organisers: everything runs on the **Supabase free plan**. Vercel is on its free Hobby plan too.

## The main idea

The free plan allows **200 live connections**, and we have 1500+ people. So only staff get a live connection. Everyone else reads one shared feed.

| Who | How updates arrive | Delay |
|---|---|---|
| Coordinators, volunteers, admins (about 100 people) | Live connection to Supabase | Instant |
| Participants and judges (1500+) | One shared feed, copied by Vercel's CDN | Usually 1 to 2 minutes, while the app is open |

1500 phones asking for the feed cost Supabase about 2 requests a minute, because the CDN answers the rest.

A team alarm works the same way. The feed lists only the IDs of teams with an alarm, and a phone rings if its own team is listed. The coordinator is already in the room, so a short delay is acceptable.

## Free limits and our estimate

Limits checked on 31 December 2026. Usage figures are estimates until the load test.

| Limit | Free plan | Our estimate | Safe? |
|---|---|---|---|
| Supabase live connections | 200 | About 100 | Yes |
| Supabase live messages per second | 100 | Below 20 | Yes |
| Supabase database | 500 MB | Below 50 MB | Yes |
| Supabase data sent | 5 GB a month | Below 1 GB | Yes |
| Supabase monthly users | 50,000 | About 1700 | Yes |
| Supabase server | Shared CPU, 500 MB memory | Light, but bursts are a risk | **Load test** |
| Vercel requests | 1,000,000 a month | About 500,000 | **Watch closely** |
| Vercel data sent | 100 GB a month | Below 10 GB | Yes |

Sources: [Supabase pricing](https://supabase.com/pricing), [Realtime limits](https://supabase.com/docs/guides/realtime/limits), [Vercel Hobby plan](https://vercel.com/docs/plans/hobby)

**Vercel requests** is the tightest limit. If 300 of 1500 phones are on screen at any time and each checks once a minute, 24 hours makes about 432,000 requests. If all 1500 stayed on screen all day it would be 2.1 million, which is over the limit, and Vercel can then block the site for up to 30 days. Two controls:
- Phones check only while the app is on screen.
- An admin can raise `feed_seconds` during the event, and every phone slows down.

Do the load test at least 31 days before the event, or on a separate project, so it does not use up the event's allowance.

## Login without paid email

| Problem | Answer |
|---|---|
| Supabase's built-in email sends only 2 messages an hour | **Sign in with Google.** It sends no email and gives a confirmed address |
| Campus Wi-Fi may give everyone one IP address, and Supabase allows 150 sign-ins per 5 minutes for each IP | Everyone logs in at home before event day and stays logged in |
| Logins renew every hour, which also counts towards that limit | Set the login token to last 24 hours. Access rules are still checked on every request |

Participants must register with the Google account they will use to log in.

## What the free plan does not give us

| Missing | What we do |
|---|---|
| The project pauses after 1 week without activity | Use it weekly, and open it the day before the event |
| No automatic backups | Export the database before the event and every 3 hours during it |
| Only 1 day of logs | Our own `audit_log` keeps important changes |
| No room to grow on the day | Printed room lists, duty rota and rest sheets |

## Rules for the code

1. Only staff open a live connection. The database refuses everyone else.
2. The shared feed never holds names, phone numbers or rest details. Anyone on the internet can read it.
3. Never send timer ticks. Phones count down by themselves.
4. Scanners sync in batches of up to 100.
5. Every scan gets its ID on the device, so a retry cannot create a second record.
6. The staff dashboard refreshes every 15 seconds at most.

## Load test

Run `tests/load/checkin.k6.js` against a separate project, never the live one.

- 2000 simulated users open the app within 10 seconds
- 10 scanners sync batches for 15 minutes
- Pass: under 1% errors, and 95% of requests under 800 ms

**If the test fails on free plans**, the choices are fewer features on the day, or Supabase Pro for one month (from $25). That decision belongs to the organisers, so test early enough to make it.
