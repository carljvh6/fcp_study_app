# Hosting options

Goal: use FCP Study Buddy from a browser anywhere, and later as an app on an Android phone.

Written 13 December 2026. Prices and regions change, so check the linked pages before deciding.

## What the app needs from a host

These facts narrow the options a lot:

1. **It writes to SQLite files on disk.** `db/fcp_resources.sqlite` (reviews) and `data/*.sqlite` (history, playlist, uploads) are written by the app through better-sqlite3. A host must give it a **persistent disk that one server owns**. Serverless hosts (Cloud Run, Firebase App Hosting, Vercel) throw their disk away on every restart and run several copies at once, so SQLite writes there get lost. On those hosts the data has to move to a database service.
2. **Large private files.** The two textbook PDFs are 282 MB and 58 MB, and the uploads folder will grow. They need object storage or a disk, not the app bundle.
3. **The textbooks are copyrighted.** They must never be publicly downloadable, so the whole app has to sit behind a login. Use a single-user login, or Google sign-in restricted to your account.
4. **Uploads can contain PII** (the "Contains PII" flag), including patient data. That makes POPIA relevant. Prefer a South African region (Google's `africa-south1` is in Johannesburg), keep the data encrypted at rest (all the big clouds do this by default), and limit access to your login. Decide whether PII uploads should be allowed on a hosted copy at all, or only on your own machine. This is the open TODO in `src/lib/uploads/store.ts`.
5. **Light load.** It's one user, so cost should be close to zero, and cold starts are the main speed problem.
6. **Android later.** Any of the options below can serve a PWA (see the last section). None of them blocks an Android app.

## Options

### 1. Google Cloud: one small VM (Compute Engine) with a persistent disk

The app runs as it does now (Docker or `next start`) on a small VM in `africa-south1`. SQLite and the PDFs sit on the VM's persistent disk. Caddy handles HTTPS, and a login sits in front of everything: Google's Identity-Aware Proxy, or a simple auth layer in the app.

- **Pros**
  - Almost no code changes; SQLite, files and the PDF search stay as they are.
  - Data stays in Johannesburg.
  - Always on, so no cold starts.
  - Disk snapshots, or Litestream streaming to Cloud Storage, give backups.
  - Predictable cost: a small VM plus disk, roughly the price of a coffee or two a month. The free-tier e2-micro is only in US regions and is a bit small for Next.js with a 282 MB PDF.
- **Cons**
  - You look after a server: OS updates, restarts and HTTPS renewal (Caddy automates the last).
  - It's one machine, so a bad deploy takes it down until you fix it.
  - Scaling is manual, though for one user that doesn't matter.

### 2. Firebase App Hosting (or Cloud Run) with Firebase services

This is the "proper Firebase" route.
- App Hosting builds and runs the Next.js app on Cloud Run.
- Firebase Auth handles login.
- Cloud Storage holds the PDFs and uploads (with signed URLs).
- Firestore, or Cloud SQL (Postgres), holds reviews, history and the playlist.

The read-only parts can stay SQLite inside the container image: the resources DB tables built by the script, and the textbook search index.

- **Pros**
  - Fully managed: deploys come from GitHub pushes and there's no server to patch.
  - Scales to zero, and the free allowances cover one user easily.
  - Firebase Auth gives Google sign-in in a few lines.
  - It fits a later Android app well: the same Auth, plus Firestore offline sync if you ever build a native app.
  - Cloud Run is available in `africa-south1`. App Hosting's own region list is shorter, so check it.
- **Cons**
  - The biggest code change. Every write path needs rewriting for Firestore or Postgres: reviews, history, playlist, uploads and the priority list. The build script also needs a step to split read-only data from user data.
  - Cold starts of a few seconds after it has been idle, unless you pay for a minimum instance.
  - The PDF route needs reworking to redirect to signed Cloud Storage URLs instead of streaming from disk.
  - Needs the Blaze (pay-as-you-go) plan with a billing account. Set a budget alert and a Cloud Run spend cap.
- **Middle route:** Cloud Run plus **Turso** (hosted libSQL, SQLite-compatible) instead of Firestore. Far less rewriting, because the queries stay SQL, but it adds a third-party service and data may leave South Africa.

### 3. Fly.io (or Railway or Render) with a volume

Like option 1, but a platform runs the container and attaches a persistent volume for SQLite and files. Fly has had a Johannesburg region.

- **Pros**
  - SQLite works unchanged.
  - Deploys from a Dockerfile with one command, and there's no OS to patch.
  - Cheap for one small machine.
- **Cons**
  - A volume is tied to one machine in one region, so backups (Litestream) are your job.
  - Auth is your job.
  - Fly has published plans to consolidate regions. One changelog entry maps Johannesburg to Frankfurt, which would move your data to the EU, so check before relying on it.
  - Railway and Render have no African regions.

### 4. Vercel

The best Next.js developer experience, with preview deploys and so on.

- **Pros:** zero-config Next.js, and a good free tier for personal use.
- **Cons:**
  - Serverless only, so the SQLite writes and local files have to move to external services, as in option 2.
  - Function size limits make the 282 MB PDF impossible to bundle; it needs blob storage.
  - No South African region for functions.
  - Most of option 2's work without Google's region or Firebase Auth.

### 5. Keep it on your Mac and reach it securely: Tailscale or a Cloudflare Tunnel

The app keeps running at home. Tailscale gives your phone a private connection to the Mac. Alternatively, a Cloudflare Tunnel with Cloudflare Access (login) gives a URL without opening ports.

- **Pros**
  - Zero cost and zero code changes.
  - Textbooks and PII never leave your machine, which is the simplest position for copyright and POPIA.
  - Up and running in about 15 minutes.
- **Cons**
  - Only works while the Mac is on and awake.
  - Your home upload speed limits PDF loading on the phone.
  - Not a real "hosted" app.

## Recommendation

1. **Now: option 5 (Tailscale).** It's free, takes minutes to set up, and you can use the app on your phone this week. That shows what you actually use on mobile before you spend effort on hosting.
2. **For real hosting on Google: option 1 (a small VM in `africa-south1`) with Identity-Aware Proxy or Google sign-in, plus Litestream backups to Cloud Storage.** It keeps all the SQLite work as it is, keeps data in South Africa, and costs a few dollars a month.
3. **Choose option 2 (Firebase) only if you want the managed, scale-to-zero setup, or plan a native Android app with offline sync.** It's a real rewrite of the data layer, so do it deliberately and not as part of "getting it online".

Whatever you choose:
- Add a login before anything is reachable from the internet.
- Keep the textbook PDFs private.
- Decide where PII uploads may live.

## Android

The options, in increasing order of work:

1. **Progressive Web App (PWA).** Add a web app manifest, icons and a small service worker. Chrome on Android then offers "Add to home screen" / "Install app", and the app opens full screen with its own icon.
   - The camera button already uses the phone's camera.
   - The podcast player keeps playing in the background, and the Media Session API adds lock-screen controls.
   - This is a day's work and works with every hosting option.
2. **Trusted Web Activity.** Wrap the PWA with Bubblewrap to publish it on the Play Store. It's the same web app inside a Play Store package, with very little extra code.
3. **Capacitor or a native app.** Only needed for deep phone features: offline downloads of podcasts and textbooks, or native notifications for reviews that are due. Firebase (option 2) fits this path best.

Suggested path: make it a PWA now, keep the URL behind login, and consider Play Store or Capacitor only if the PWA falls short.

## Sources

- [Firebase App Hosting costs](https://firebase.google.com/docs/app-hosting/costs)
- [Firebase pricing](https://firebase.google.com/pricing)
- [Cloud Run locations](https://cloud.google.com/run/docs/locations)
- [Fly.io regions](https://fly.io/docs/reference/regions) and [pricing](https://fly.io/pricing)
- [Fly.io region consolidation changelog](https://fly.io/changelog/2027-region-consolidation/)
