# Scaling to 1500+ participants

Design target: 2000 people (1500 participants, staff, and headroom).

## Expected load

These are planning assumptions, to be replaced with load test results.

| Moment | Estimate |
|---|---|
| Gate check-in | 10 scanners, 6 s per scan: 100 scans a minute, 1500 people in 15 minutes |
| Everyone opens the app after an announcement | 2000 opens in 10 s: 200 page loads a second, served by the CDN |
| Meal time | 1500 scans in 45 minutes: about 33 a minute |
| Live connections | Up to 2000 at once |

Scans are light work for Postgres. The real risks are login limits, live connections and weak Wi-Fi.

## Supabase limits that affect us

Checked on 28 December 2026.

| Limit | Free | Pro | We need |
|---|---|---|---|
| Realtime connections | 200 | 10,000 | 2000 |
| Realtime messages per second | 100 | 2500 | 2000 per announcement |
| Sign-ins and token refreshes per IP | 150 per 5 min | 150 per 5 min | Raise it: campus Wi-Fi may share one IP |
| OTP or magic link requests per IP | 30 per 5 min | 30 per 5 min | Raise it, or log in before event day |
| Built-in login emails | 2 per hour | 2 per hour | Custom SMTP is required |

Sources: [Realtime limits](https://supabase.com/docs/guides/realtime/limits), [Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits)

**The Pro plan is needed for the event.** The free plan is fine for development.

## Rules for the code

1. Use one shared live channel, `event:live`, plus one personal channel for each user's alerts. Do not subscribe to table changes per user.
2. Leave at least 2 seconds between announcements. We count each delivery as one message, so one announcement uses up to 2000 of the 2500 per second.
3. Never send timer ticks. Send the end time once.
4. Scanners sync in batches of up to 100.
5. Every scan gets its ID on the device, so a retry cannot create a second record.
6. The dashboard refreshes every 15 seconds and only for staff.

## If something fails

| Failure | Fallback |
|---|---|
| Internet down at the gate | The scanner keeps working offline |
| Participant's phone is dead | A volunteer searches by name or phone number |
| Live channel drops | The app fetches the latest announcements when it reconnects |
| Supabase is down | Scans wait on devices. Room lists are printed the night before |

## Load test before the event

Run `tests/load/checkin.k6.js` against a staging project, never the live one.

- 2000 simulated users opening the app within 10 seconds
- 10 scanners syncing batches for 15 minutes
- Pass: under 1% errors, and 95% of requests under 800 ms

A load test from one machine uses one IP, so it also shows what campus Wi-Fi will do.
