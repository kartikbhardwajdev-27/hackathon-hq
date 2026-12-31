# Setup

You need Node.js 22.18 or newer, a Supabase account and a Google account. Use **two separate Supabase projects**: one for testing and load tests, one for the real event. Menu names on these websites can change a little.

## 1. Create the Supabase project

1. On [supabase.com](https://supabase.com), create a project on the free plan. Choose **Mumbai (ap-south-1)**, the closest region.
2. In a new terminal tab, in this folder:

```bash
npm install
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase db push
```

`db push` creates every table, access rule and function. YOUR_PROJECT_REF is in the project's web address.

3. In **Realtime > Settings**, turn off **Allow public access**, so only private channels work.
4. In the **Auth** settings, set the access token (JWT) expiry to **86400** seconds. See [scaling.md](scaling.md) for the reason.

## 2. Make yourself the first admin

In the Supabase **SQL Editor**, with your own name and Google email in small letters:

```sql
insert into public.staff (email, full_name, role)
values ('you@gmail.com', 'Your Name', 'admin');
```

Add everyone else inside the app, under **People > Staff**.

## 3. Google sign-in

1. In the [Google Cloud console](https://console.cloud.google.com), create a project and open **Google Auth Platform**.
2. Set up the consent screen for **External** users with the app name and your email. Only the basic email and profile permissions are needed.
3. **Publish the app to production.** In testing mode, Google lets in only 100 people that you list by hand.
4. Create an **OAuth client** of type **Web application**. Add this redirect address:
   `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`
5. In Supabase, under **Auth > Providers > Google**, paste the client ID and client secret, and turn it on.
6. Under **Auth > URL Configuration**, set the site URL to your app's address, and add these redirect addresses:
   - `http://localhost:3000/login`
   - `https://YOUR_APP.vercel.app/login`
7. For the **real event** project, turn the **Email** provider off, so Google is the only way in.

## 4. Run it on your computer

```bash
cp .env.example .env.local
npm run keys
npm run dev
```

Before `npm run dev`, open `.env.local` and add the project URL and **publishable** key from **Project Settings > API Keys**. `npm run keys` makes the pair of keys that signs QR passes. Open <http://localhost:3000>.

The camera works on `localhost` and on `https://` addresses only.

## 5. Put it online

1. On [vercel.com](https://vercel.com), import the GitHub repository.
2. Add these four environment variables, with the values from `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `NEXT_PUBLIC_PASS_PUBLIC_KEY`
   - `PASS_PRIVATE_KEY`
3. Deploy, then finish step 3.6 with the new address.

Never add `SUPABASE_SECRET_KEY`, `DEMO_PASSWORD` or, for the real event, `NEXT_PUBLIC_PASSWORD_LOGIN` to Vercel.

Vercel's free plan is meant for personal, non-commercial projects. Check its terms if the event has paid tickets or sponsors.

## Before the event

- [ ] Load test passed on the test project ([load-testing.md](load-testing.md))
- [ ] Overview shows no remaining setup steps
- [ ] Every coordinator, volunteer and judge has signed in once, at home
- [ ] Participants have signed in once, at home, and opened their pass
- [ ] Badges printed for each room, and tried with the scanner
- [ ] A trial run on campus Wi-Fi, with phones from different brands
- [ ] Room lists, duty rota and blank rest sheets printed
- [ ] `PASS_PRIVATE_KEY` stored safely by two people. If it is lost, every pass must be made again

## During the event

Export the database every 3 hours, because the free plan has no backups:

```bash
npx supabase db dump --data-only -f backup-1.sql
```

The file holds personal data. Keep it off GitHub, and delete it after the event.
