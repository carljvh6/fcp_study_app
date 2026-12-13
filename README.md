# FCP Study Buddy

A Next.js web app for studying and revising for the CMSA FCP(SA) examinations.

## Running it

```bash
npm install
npm run dev     # http://localhost:3000
npm run build   # production build
npm run lint
```

Node 20.9 or newer is needed.

## What's in it

| Tab | Route | Source |
|---|---|---|
| Part II topics | `/topics` | `docs/fcp-part-2-syllabus.md` |
| Priority topics | `/priorities` | Firestore: `users/{uid}/state/priorities` |
| Reviews | `/reviews` | Firestore: `users/{uid}/reviewEvents`, `reviewSchedule` |
| Podcasts | `/podcasts` | `docs/podcast_topics.md` + each show's RSS feed |
| Playlist | `/playlist` | Firestore: `users/{uid}/state/player`, `episodes` |
| Textbooks | `/textbooks` | PDFs in Firebase Storage under `books/` (private), optionally kept on the device |
| History | `/history` | Firestore: `users/{uid}/history` |
| Add resource | `/add-resource` | Files in Firebase Storage under `uploads/`, details in Firestore |

- **Part II topics** lists each system from the syllabus with its "must know" and "must recognise"
  conditions, procedures and test interpretation. Search across everything. Click any condition
  to open a box with its Harrison's and Kumar & Clark chapters and mentions (each opens the PDF
  at that page in the Textbooks tab), the podcast episodes that cover it (play them in place),
  and buttons to add it to the top or bottom of your review list. The box reads
  the reference data in `src/data/reference/` through `/api/topics/resources`. You can still add a whole topic too.
- **Priority topics** is the review list: add, edit, delete, reorder, set a priority, write notes
  and tick items off as reviewed. It's saved to your account in Firestore.
- **Reviews** shows everything you've logged. It has totals (topics reviewed, reviews by depth, reviews due now, reviews planned this week), the reviews due and planned (overdue in red), coverage per chapter, every reviewed topic (sortable, e.g. longest since last review), and the full review log (filter by chapter, name or depth; hover a row to delete it). Click any topic to open its box and log another review.
- **Podcasts** lists every Curbsiders, CPSolvers and CardioNerds episode with search and topic filters, and plays them in a player that stays open across tabs and remembers where you stopped. `/api/podcasts/audio` finds each episode's audio in the show's RSS feed (Audioboom's direct MP3 link for The Curbsiders).
- **Playlist** is your podcast up-next queue. Every episode (Podcasts tab, a topic's box, your history) has **⤒ start** and **⤓ end** buttons to add it to the start or end of the playlist (or move it there). Reorder or remove episodes on the Playlist tab. When an episode finishes it leaves the playlist and the next one plays (switch this off on the tab); the player's ⏭ button skips to the next one. The player saves the last episode and where you stopped in every episode (every 15 seconds, on pause and when the tab is hidden or closed), and brings the last episode back, paused at that point, when you open the app.
- **History** lists everything you've done, by day: topics you opened (clicking a condition; hovering in the topics bar doesn't count), textbook pages you opened (with the book chapter, from the page maps) and podcasts you listened to (from where to where). Filter by kind or search it, click an entry to go back to it, hover to delete one, or clear it all. Opening the same thing again within a minute isn't logged twice.
- **Add resource** uploads a file or takes a photo (on a phone, the phone's camera; on a computer, the webcam), files it under one or more syllabus topics, with an optional title and notes and a **Contains PII** tick box saved with it. Files go straight from the browser to Firebase Storage (`uploads/{uid}/{uploadId}/{file name}`, up to 25 MB, with progress and **Cancel**), and their details to Firestore. Your resources are listed below the form; clicking one opens it in a new tab, read with your sign-in (no shareable links are made). Types the browser shouldn't show (HTML, SVG, …) download instead. **TODO (POPIA):** uploads ticked Contains PII should go to a separate bucket in Johannesburg (africa-south1), which doesn't exist yet; set its name in `PII_UPLOADS_BUCKET` in `src/lib/uploads/config.ts` once it does (and deploy `storage.rules` to it). Until then they go to the main bucket; each upload records its bucket, so older ones keep opening.
- **Topics bar:** every tab except Part II topics shows the syllabus as a left bar. Systems start collapsed and open on click, a filter box narrows the list, and hovering over a condition shows the same resources box beside the bar (move onto the box to use it; clicking the condition opens it as a full box). Hide it with ‹ and bring it back with the Topics tab on the left edge; it remembers which you chose.
- **Textbooks** reads Harrison's and Kumar & Clark with PDF.js, opened at a given PDF page with `?page=` (the links from topic boxes, search and history do this). The PDFs are in the private Firebase Storage bucket under `books/`; the app finds each book's file there by name ("harrison", "kumar"; see `src/lib/textbooks.ts`, where `storagePath` pins an exact file). Online, the reader loads only the parts of the file it needs, as you (Firebase ID token, so `storage.rules` decide), so opening page 1100 of Kumar & Clark fetches about 2 MB of its 60 MB. **Download for offline** (next to the book buttons) keeps the whole book on this device (Cache API, with `navigator.storage.persist()`), shows its size and has a **Remove** button; the reader then opens that copy, also offline once the app is loaded. Only pages near the screen are drawn. The reader has page jump and zoom; there's no text selection or find-in-page (use the search box). **Read mode** (button above the reader) shows only the book, filling the window, with no header, topics bar or player; it keeps your page, stays on until you leave it (Esc or the button at the bottom right), and has a full-screen button to hide the browser bars too.
  **Bucket CORS (once):** the reader fetches the PDFs from the browser with `Range` and `Authorization` headers, which the bucket must allow. New `*.firebasestorage.app` buckets have no CORS setting, and the reader then shows "Couldn't fetch the book (check the bucket's CORS setting…)". Apply `cors.json` (in this repo) from Cloud Shell or any machine with gcloud signed in:

  ```bash
  gcloud storage buckets update gs://fcp-study-app.firebasestorage.app --cors-file=cors.json
  ```

  Check it with `gcloud storage buckets describe gs://fcp-study-app.firebasestorage.app --format="default(cors_config)"`. Origin `*` is fine here: every read still needs your Firebase sign-in, and the rules allow only you.

  A search box finds pages in both books (or one) as you type: every word must be on the page, "quotes" match a phrase, and clicking a result opens the reader at that page. The search runs on your device, not the server: **Download search index** (next to the book buttons, about 58 MB, once per device) copies the full-text index from the bucket's `index/` folder into the browser's private storage, where SQLite (WebAssembly, in a background worker) searches it, also offline. When the index in the bucket is rebuilt, an **Update** link appears; **Remove** deletes it from the device. The index holds the books' text, so it's git-ignored and never part of the deployed app. Build it on your computer whenever you add or replace a PDF (needs poppler's `pdftotext`: `brew install poppler`; takes about 30 seconds), then upload `db/textbook_search.sqlite` to `index/` in Firebase Storage (the app uses the first `.sqlite` file there):

  ```bash
  python3 scripts/build_textbook_index.py
  ```

## Resources database

`db/fcp_resources.sqlite` links every Part II syllabus topic to its resources, and holds your review history. Update it after changing any of the source files in `docs/`:

```bash
python3 scripts/build_resources_db.py
```

**The app reads the reference data from JSON, not from this database.** After updating the database, the script runs `scripts/export_reference_json.py`, which writes the topics, textbook references and podcast references (never your reviews) to `src/data/reference/` (`topics.json`, `textbook-refs.json`, `podcast-refs.json`). Commit those files: they are bundled with the app and read by `src/lib/resources/reference.ts`, so the deployed app doesn't need the SQLite file for them. They hold only titles, page numbers, ids, short index notes, podcast metadata and links, no textbook text (the repo is public). Topic ids are the same as `topics.id`. The database is still used for your review history until that moves to Firestore. To re-export without rebuilding: `python3 scripts/export_reference_json.py`.

| Table | One row per | Key columns |
|---|---|---|
| `topics` | syllabus topic | `name`, `chapter` (e.g. Cardiology), `category` (presentation, must_know, must_recognise, procedure, interpretation, topic) |
| `textbook_refs` | Harrison's or Kumar & Clark reference for a topic | `book`, `ref_type` (`chapter` or `mention`), chapter, book pages, PDF pages |
| `podcast_episodes` | podcast episode | `podcast`, `title`, `date`, `url`, `tags` |
| `podcast_refs` | episode that addresses a topic | `topic_id`, `episode_id`, `matched_term` |
| `review_events` | time you reviewed a topic | `topic_id`, `depth` (brief, medium, thorough), `reviewed_on` (YYYY-MM-DD), `notes` |
| `review_schedule` | topic with a planned review | `topic_id`, `next_review_on` |

The script updates the database in place and never deletes it:

- **Topics keep their ids.** A topic is matched on its syllabus section, category and name (some tests are listed twice in a section, as a procedure and under interpretation). New syllabus topics are added. Topics that leave the syllabus are removed, unless you have reviews for them.
- **`textbook_refs`, `podcast_episodes` and `podcast_refs` are rebuilt from `docs/`.** A book's references are only replaced when its page map is there, so a missing `docs/fcp-part-2-kumar-clark-pages.md` keeps the Kumar & Clark references already in the database rather than wiping them.
- **`review_events` and `review_schedule` are yours.** The script only creates them if they're missing.

The `topic_resource_counts` view gives the number of references per topic. Harrison's references come from `docs/fcp-part-2-harrison-pages.md`: the main chapters are `chapter`, and the extra index pages are `mention`. Kumar & Clark references come from `docs/fcp-part-2-kumar-clark-pages.md`, which only covers conditions, not procedures. A reference spanning 3 or more pages counts as `chapter` (a dedicated chapter or section), and shorter ones count as `mention`. Episodes are matched to a topic when the episode title contains the topic's name, a US spelling of it, or a common synonym (listed in the script), so check `matched_term` when a match looks odd.

## Review history

Every resources box (click a condition, or hover it in the topics bar) has a **Your reviews** section: log a review as brief, medium or thorough on a date, see past reviews (hover one to delete it), and set the date of the next review (or +3 days / +1 week / +1 month).

It's stored in Firestore (`reviewEvents` and `reviewSchedule`, see [Firebase](#firebase)), keyed on the stable topic ids from `src/data/reference/topics.json`. Older reviews in the `review_events` and `review_schedule` tables of `db/fcp_resources.sqlite` are copied over by the one-time import.

## Your data in data/

The app no longer uses anything in `data/`. `data/uploads.sqlite` and `data/uploads/` (old uploads), `data/history.sqlite`, `data/playlist.sqlite` and `data/priority-topics.json` (and the review tables in `db/fcp_resources.sqlite`) are only read by the one-time import below. Keep them until you've run it and checked your data in the app.

## Firebase

The app is moving to Firebase (project `fcp-study-app`). Sign-in, the security rules, your study data in Firestore, the textbooks and your uploads in Storage are in place; server-side checks and hosting are still to come.

- **Signing in:** the app shows a "Sign in with Google" screen until you sign in. Locally, run `npm run dev` and sign in at http://localhost:3000 (`localhost` is an authorised domain in Firebase Auth by default). Your photo, name and **Sign out** are at the top right. The web config is in `src/lib/firebase/config.ts`; it isn't secret.
- **Owner only:** if `NEXT_PUBLIC_OWNER_UID` is set (in `.env.local` locally, in `apphosting.yaml` on App Hosting), any other Google account sees "This account doesn't have access". Find your UID in the Firebase console under Authentication → Users.
- **Security rules:** `firestore.rules` (only the owner, only under `/users/{uid}/…`) and `storage.rules` (only the owner; files under `uploads/{uid}/` only in your own folder and at most 25 MB), both deny everything else. `firebase.json` and `.firebaserc` point the Firebase CLI at them: `firebase deploy --only firestore:rules,storage`.
- **Owner UID:** `BJmncRojHCWie8a5Lr2kRVrurtF3` (not a secret) is set in `firestore.rules`, `storage.rules` and `apphosting.yaml`. If it ever changes, update all three and redeploy the rules. For local dev put `NEXT_PUBLIC_OWNER_UID=BJmncRojHCWie8a5Lr2kRVrurtF3` in `.env.local`.
- **Not yet safe to roll out.** The sign-in screen only hides the UI. The Next.js server routes (podcasts, topic resources) don't check who's asking yet. Don't roll the app out on App Hosting until the later steps add server-side checks and move those.

### Your data in Firestore

Everything you save is under `users/{uid}/` (the rules allow nothing else), written from the browser with the Firestore SDK as the signed-in user. Firestore keeps an offline cache in the browser (IndexedDB, shared by open tabs): the app works offline, and changes made offline are sent when you're back online. Topic ids are the stable ids from `src/data/reference/topics.json`.

| Path | One document per | Fields |
|---|---|---|
| `reviewEvents/{id}` | review you logged | `topicId`, `depth` (brief, medium, thorough), `reviewedOn` (YYYY-MM-DD), `notes`, `createdAt` (ISO) |
| `reviewSchedule/{topicId}` | topic with a planned review | `nextReviewOn` (YYYY-MM-DD), `updatedAt` |
| `state/priorities` | (one document) | `items`: the review list in order (`id`, `title`, `notes`, `priority`, `syllabusTopic`, `done`, `createdAt`, `updatedAt`), `updatedAt` |
| `history/{id}` | topic opened, textbook page opened or podcast listened to | `kind` (topic, textbook, podcast), `occurredAt` (ISO, orders the list), `source`, then the topic, book or episode details as before (`topicId`, `topicName`, `chapter`, `bookSlug`, `pdfPage`, `bookChapter`, `episodeId`, `startSeconds`, `endSeconds`, …) |
| `state/player` | (one document) | `playlist`: the up-next queue in order (episode details + `addedAt`), `lastEpisodeId`, `rate`, `updatedAt` |
| `uploads/{uploadId}` | resource you added | `topicIds`, `topics` (id, name, chapter, category), `title`, `notes`, `fileName`, `contentType`, `size`, `storagePath`, `bucket`, `containsPii`, `source` (file, camera), `createdAt` |
| `episodes/{episodeKey}` | episode you've played | episode details, `positionSeconds` (where you stopped), `durationSeconds`, `finishedAt`, `updatedAt`. `episodeKey` is the episode id URI-encoded (ids contain a URL) |

Positions are kept per episode (not just for the current one) because the player resumes any episode where you left it. While playing, your place is saved every 15 seconds and when you pause, finish, switch episode or hide the tab, so about four writes a minute of listening.

The code is in `src/lib/firebase/firestore.ts` (setup, `users/{uid}` paths) and one `client.ts` per feature: `src/lib/reviews/`, `src/lib/priorities/`, `src/lib/history/`, `src/lib/playlist/`, `src/lib/uploads/`.

### One-time import of your local data

`/dev/import` copies your reviews, review list, history, playlist, podcast positions, last episode and speed from the local files into your account, and uploads your old resources' files to Storage with their details. It only exists under `npm run dev` (`page.dev.tsx` is only a page in dev; production builds don't have the route). The dev server reads the files, and your signed-in browser writes them to Firestore, so no service-account key is needed.

1. `npm run dev`, open http://localhost:3000 and sign in with Google.
2. Go to http://localhost:3000/dev/import. The table shows what's in the local files and what's in Firestore now.
3. Click **Import into Firestore**. The "after" column should then match or exceed the local files.
4. Check the Reviews, Priority topics, History, Playlist and Add resource tabs.

Running it again is safe. Imported reviews and history entries get fixed ids (`sqlite-<row id>`) and planned reviews and episodes are keyed on topic and episode ids, so a second run overwrites the same documents. The review list and playlist keep what's already in your account and add the local items it doesn't have. Old uploads get fixed ids too (`sqlite-<row id>`); one already in your account is skipped, so files aren't uploaded twice. Files over 25 MB are listed as problems and not imported. The local files aren't changed.

## TODO

- POPIA: create the PII uploads bucket in Johannesburg (africa-south1), set `PII_UPLOADS_BUCKET`, deploy the Storage rules to it, and decide what happens to PII uploads already in the main bucket.
- Hosting: moving to Firebase (project `fcp-study-app`); the earlier hosting options write-up was removed.

## Layout

- `src/app/` holds the routes. Each tab is its own route folder, such as `src/app/topics/`. The other tabs sit in the `src/app/(study)/` route group (the brackets keep it out of the URL), whose layout adds the Part II topics bar on the left (`src/components/topics/TopicSidebar.tsx`).
- `src/lib/nav.ts` lists the tabs shown in the header. To add a tab, create its route and add an entry here.
- `src/lib/priorities/client.ts`, `src/lib/reviews/client.ts`, `src/lib/history/client.ts` and `src/lib/playlist/client.ts` read and write your data in Firestore (see [Your data in Firestore](#your-data-in-firestore)).
- `src/lib/resources/reference.ts` loads the reference data (topics, textbook and podcast references) from `src/data/reference/*.json`; `topic-resources.ts` builds a topic's resources box from it.
- `src/lib/textbooks.ts` lists the books; `src/lib/textbook-storage.ts` reads them from Storage and keeps offline copies; `src/components/textbooks/PdfViewer.tsx` is the PDF.js reader (loaded only on the Textbooks page). PDF.js's worker, fonts and character maps are copied to `public/pdfjs/` (git-ignored) by `scripts/copy-browser-assets.mjs` on `npm install`, `npm run dev` and `npm run build`; the same script copies SQLite's `sqlite3.wasm` to `public/sqlite-wasm/`.
- `src/lib/device-search/` is the on-device textbook search: `search.worker.ts` (SQLite with FTS5 in a Web Worker, index kept in OPFS via the opfs-sahpool VFS), `client.ts` (finds and downloads the index from Storage, tracks its version) and `shared.ts` (query syntax, result types).
- `src/lib/syllabus/` parses the syllabus Markdown into typed topics (`parse.ts`, `types.ts`) and loads the Part II file (`part2.ts`).
- `src/components/` holds shared UI: the tab bar and the topics browser.
- `docs/` holds the syllabi as Markdown. See [docs/README.md](docs/README.md).
