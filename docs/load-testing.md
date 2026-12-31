# Tests and load tests

| Command | What it checks | Needs |
|---|---|---|
| `npm run check` | Code style, types, logic, all database rules, and the build | Nothing |
| `npm run test:browser` | Whole flows in real browsers: gate, rest alarm, emergency, judging | A running app with demo data |
| `npm run load-test` | 1500 people opening the app, then normal event hours | A running app with demo data |

**Never use the real event's project.** The demo script stops by itself if it finds real people.

## Prepare a test project

1. Follow [setup.md](setup.md) for a separate test project. Google sign-in is not needed. Keep the **Email** provider on.
2. Add these lines to `.env.local`:

```
NEXT_PUBLIC_PASSWORD_LOGIN=true
SUPABASE_SECRET_KEY=the secret key from Project Settings > API Keys
DEMO_PASSWORD=a new password with 12 or more characters
```

3. Fill the project with an event in progress: 1500 people, 375 teams, 38 rooms, 76 coordinators.

```bash
npm run demo
```

It prints an account for each role. `npm run demo:clear` removes everything again. The demo event runs for 18 more hours, so clear and fill it again on another day.

## Run the load test

On your own computer, with the app running in another terminal tab (`npm run build`, then `npm start`):

```bash
npm run load-test
```

Against the test app on Vercel, which is the result that counts:

```bash
npm run load-test -- --app https://YOUR_TEST_APP.vercel.app
```

| Option | Default | Meaning |
|---|---|---|
| `--people` | 1500 | How many people open the app |
| `--open-seconds` | 60 | How quickly they all open it. Try 10 for a hard test |
| `--minutes` | 2 | How long the event hours are copied |

**It passes** if fewer than 1% of requests fail and 95% finish within 800 ms.

One run uses about 3,500 of Vercel's 1,000,000 free monthly requests, and a small part of Supabase's 5 GB. All requests come from one computer, so Vercel may slow them down as if they were an attack. If you see many `HTTP 403` or `429` errors, wait, and try fewer people first.

## Results so far

31 December 2026, with the real Supabase services and the app on one small Linux computer (2 processor cores), without internet delay:

| Test | Requests | Failed | 95% finished within |
|---|---|---|---|
| 1500 people in 60 seconds | 4,500 | 0 | 18 ms |
| 1500 people in 10 seconds | 4,500 | 0 | 694 ms |
| Two minutes of event hours: scans, rooms, overview, feed | 840 | 0 | 43 ms |

This shows that the app and database are efficient. **It does not replace a test on the free online plans**, where the server is shared and the internet adds delay.
