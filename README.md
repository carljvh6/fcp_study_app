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
| Add resource | `/add-resource` | Files, photos and voice notes in Firebase Storage under `uploads/`; links, podcasts and all details in Firestore |
| Inbox | `/inbox` | Firestore (resources with status `inbox`) |
| Access (owner only) | `/access` | Firestore: `access/{uid}` |

- **Ward Management** (`/ward`) is a separate module, switched to with the **FCP Study | Ward Management | Life Admin** button next to your name: a to-do board of your patients, with a column per ward. Add a patient (name, surname, folder number, birthdate, ward, picture of their sticker), then the work to do: bloods, radiology, procedures, discharge (prep or do it) or other. Tick the common ones (FBC, CXR, LP, …) or type; bloods added together are one task, anything else is a task each. A card shows their age next to the birthdate. **📋 Copy** next to the folder number on a card copies it. Any number of pictures can be added to a patient (📷 on the card). Tick work off, show one kind of work across all wards, for today (with what's overdue or has no date), tomorrow or any day, drag a patient's card up or down in its ward, or to another ward, by the ⠿ (or with a mouse by the whole card; or change the ward under Edit). **Minimise** on a column leaves only the patients' names, with **Not clerked** for who still has to be, the colours of their labels, and ✓ or ✗ for whether they've been seen today (click a name for the whole card), and **Minimise all wards** does that for every ward; it's remembered on each device. Under **Settings → Appearance** you choose whether the wards are side by side or under each other on that device (unless you choose, under each other on a phone and side by side on a wider screen). Everyone has their own order of the cards, also in a firm; new patients come last. Mark patients **Discharged** or **Demised** with a date: they move to the two columns at the far right, where you can change that, put them back or delete them. That dialog has room for notes, which show on their card. A discharge can have a follow-up: at the local clinic as needed, at MOPD on a date, or phoning with results (the date is optional). Whoever still has to come to MOPD is also in the **MOPD** column, soonest first, as well as under Discharged, until that follow-up is ticked off; dropping a patient there discharges them with an MOPD date. Work for the MOPD visit can be added while discharging, and later with ＋ Add work on their card. On that day the patient and their work also show under Today, until the follow-up is ticked off (the day before, under Tomorrow). Work can have a due date (tomorrow unless you change or clear it, or today while you're showing only today; soonest first, overdue in red) and repeat (daily, every 2nd or 3rd day, weekly, every 2 weeks, monthly): ticking it off adds the next one, on the first turn after today. Procedures are marked emergency (at the top of the card), first thing in the morning or any time throughout the day. On the board, a card shows only what's still to do. Click the name or **Open card** for the whole card, whatever the filter: also what's done, and what was deleted. Nothing you delete goes for good, neither work nor patients: **🗑️ Deleted items** lists it, with who deleted it and when, and **Restore** puts it back. Below what's ticked off (work, or a discharged patient's follow-up) is when it was done and by whom; **Change** there sets another time or person (anyone in the firm, or a name you type), e.g. when someone else did it. Who really ticked it off, when, and every later change stay in the record in that popup. Work can be for a **student, intern, reg or consultant** (or anyone), when you add it or on its line; once some is, a filter shows only theirs. A patient's card also shows the **student, intern and reg** seeing them, one of each: chosen from the firm (those marked with that role first) or typed in. The open card has a box for a short description, which saves by itself and shows on the board too, and for a patient on a ward boxes for **Sick patient**, **For discharge**, **Awaiting placement** and **Outlier**: each shows in its own colour at the top of the card on the board. Every patient starts as not **Clerked** and not **Seen on consultant ward round**: tick these once it's done. If a student or intern clerked them, **Reviewed by reg** comes up to tick too; that follows from what the firm has the person who clerked marked as, and can be chosen next to Clerked. The board shows only what hasn't been done yet; the open card also who did it and when, with **Change**. For a patient on a ward, tick **Seen today** once someone has seen them: their card on the board turns lighter, until the next day starts with an empty box again. **Change** below it sets who saw them, or at what time; the record of who really ticked it stays, as with work. **Days seen** unfolds every day they were seen and by whom; **＋ Add a day** there fills in a day nobody ticked, and **Not seen** under Change takes one away. The ward field lists every ward you've used, most common first, and takes new ones. It works offline. See [Modules](#modules).
- **📷 Scan list** in Ward Management adds patients from a photo: of a patient list on a computer's screen (any table with headings such as Surname, First names, Patient name, Folder no, MRN, DOB and Ward; a ward named above the table counts for everyone in it), or of patient stickers. You then check each patient next to their piece of the photo, correct what's wrong and add the ones you tick. What's unsure is marked: not found, hard to read, a folder number of another length than the others. It also looks for each patient on all your lists (your own and every firm you're in, with who was discharged, demised or deleted) by folder number, or by name and birthdate, and says where they are: who's already there starts unticked, and who only may be (the same name, or a folder number that's one digit off) is marked to compare. The photo is read on the device (about 7 seconds) and is never sent or saved. The first time it downloads about 27 MB, and after that it also works offline. Only printed text, the right way up. See [Reading photos of patient lists](#reading-photos-of-patient-lists).
- **Life Admin** (`/life`) is a third module: your own to-do list, where any item can hold a list (e.g. Woolies → milk, bread), up to three levels. The items at the top can have a due date (tomorrow unless you change or clear it) and repeat in the same way; what's in their lists can have a date too, if you set one (a list that repeats comes back with everything in it unticked). Click an item to open its card, where you add subitems; only the box in front of it ticks it off. **📌 Make permanent** keeps an item at the top for good, e.g. a shopping list: it has no box, what you tick off in it goes to its own **Done** section, and the rest stays for next time. Drag something in a list up or down by its ⠿ (with a mouse, also by its text), also on the item's card; before that, a list is soonest first, and what you add later goes at the end. Drag it to another list in the same way, with its own list if it has one: to any item at the top, or one further down that has a list, also between your own lists and a group's; **Undo** at the bottom puts it back. Items at the top go up and down in the same way: that order is your own, also for a group's items, new ones go at the end, and **Sort by date** above them undoes it. **Hide list** below its name minimises its list, which this device remembers. What you delete goes to **🗑️ Deleted items** (of the lists you're showing), with its list: **Restore** puts it back where it was. A group can't be deleted either: its owner can archive it, which hides it from everyone in it, and restore it under 👥 Groups. An item can have a picture, such as a photo of a written list. Only you see it, apart from what's in a **group** (👥 Groups): name one and add people by the email address of the Google account they use here (they need Life Admin too), and everyone in it sees and can change every item in it. Its owner adds and removes people; the others can leave. The filter at the top shows everything, only your own or one group; what you add goes in the group you're showing, or where you choose under All. The 👤/👥 menu on an item's line (and its card) moves it with its list between your own and a group. It works offline, apart from making groups, adding people and moving items. See [Modules](#modules).
- **Notifications** (🔔 next to your name, for people with Ward Management or Life Admin) shows when someone adds you to a Life Admin group, adds or accepts you into a firm, or adds something: an item or sub-item in a group, ward work in a firm (or moves an item, sub-item or a patient with work there). Also when someone ticks off ward work in a firm. In a group, also when someone changes something or ticks it off (not when they delete it), for 14 days. What one person does in the same list is one notification, with how many are new. Click one to open that list. They follow from the lists themselves, so one goes once it's done. Under **Settings → Notifications** you can also get them as push notifications on a phone or computer, also when the app is closed: switch them on for each device, choose which ones you want, and send a test. On an iPhone or iPad the app has to be on the Home Screen. Several things in a row are one push, about 8 seconds after the last one. For ward work it names the firm and the kind of work, never the patient. Signing out switches them off on that device. See [Push notifications](#push-notifications).
- **Part II topics** lists each system from the syllabus with its "must know" and "must recognise"
  conditions, procedures and test interpretation. Search across everything. Click any condition
  to open a box with its Harrison's and Kumar & Clark chapters and mentions (and, where they cover the topic, Talley & O'Connor's *Examination Medicine* and the SAASP antibiotic prescribing guide) (each opens the PDF
  at that page in the Textbooks tab), the podcast episodes that cover it (play them in place),
  and buttons to add it to the top or bottom of your review list. The box reads
  the reference data in `src/data/reference/` through `/api/topics/resources`. You can still add a whole topic too.
- **Priority topics** is the review list: add, edit, delete, reorder, set a priority, write notes
  and tick items off as reviewed. It's saved to your account in Firestore.
- **Reviews** shows everything you've logged. It has totals (topics reviewed, reviews by depth, reviews due now, reviews planned this week), the reviews due and planned (overdue in red), coverage per chapter, every reviewed topic (sortable, e.g. longest since last review), and the full review log (filter by chapter, name or depth; hover a row to delete it). Click any topic to open its box and log another review.
- **Podcasts** lists every Curbsiders, CPSolvers and CardioNerds episode with search and topic filters, and plays them in a player that stays open across tabs and remembers where you stopped. `/api/podcasts/audio` finds each episode's audio in the show's RSS feed (Audioboom's direct MP3 link for The Curbsiders).
- **Playlist** is your podcast up-next queue. Every episode (Podcasts tab, a topic's box, your history) has **⤒ start** and **⤓ end** buttons to add it to the start or end of the playlist (or move it there). Reorder or remove episodes on the Playlist tab. When an episode finishes it leaves the playlist and the next one plays (switch this off on the tab); the player's ⏭ button skips to the next one. The player saves the last episode and where you stopped in every episode (every 15 seconds, on pause and when the tab is hidden or closed), and brings the last episode back, paused at that point, when you open the app.
- **History** lists everything you've done, by day: topics you opened (clicking a condition; hovering in the topics bar doesn't count), textbook pages you opened (with the book chapter, from the page maps) and podcasts you listened to (from where to where). Filter by kind or search it, click an entry to go back to it, hover to delete one, or clear it all. Opening the same thing again within a minute isn't logged twice.
- **Add resource** adds a **file or photo** (on a phone, the phone's camera; on a computer, the webcam), a **🎙️ voice note** (recorded in the browser: record, pause, resume and stop with a timer, listen back, or record again; up to 30 minutes, about 0.5 MB a minute, WebM/Opus or MP4 on Safari; saved as `voice-<date-time>.webm` in your own uploads folder; if the microphone is blocked it says how to allow it), a **link** (http or https), or a **podcast** (show name, optional episode and link), or a **💡 feature request** for the app (what it should do, plus optional details; no topics or PII box), with an optional title and notes and a **Contains PII** tick box. Topics are optional: without them it goes to the **Inbox** to sort later (the button says "Save to Inbox"); with them it's filed straight away. Files go straight from the browser to Firebase Storage (`uploads/{uid}/{uploadId}/{file name}`, up to 25 MB, with progress and **Cancel**); links and podcasts are saved in Firestore only, and also offline. Your filed resources are listed below the form; clicking one opens it in a new tab (files read with your sign-in, no shareable links). Types the browser shouldn't show (HTML, SVG, …) download instead. **TODO (POPIA):** uploads ticked Contains PII should go to a separate bucket in Johannesburg (africa-south1), which doesn't exist yet; set its name in `PII_UPLOADS_BUCKET` in `src/lib/uploads/config.ts` once it does (and deploy `storage.rules` to it). Until then they go to the main bucket; each upload records its bucket, so older ones keep opening.
- **Inbox** lists what you've added without topics, oldest first, with a count on its tab. Voice notes play in place, here and under Your resources (▶ Play loads the recording with your sign-in). For each one: open it, edit the title, notes and link, add topics with the same picker, tick or untick Contains PII, then **Mark sorted** (it then shows under Add resource), **Save changes** to keep it in the Inbox, or **Delete**. Below them, **Feature requests**: open ones newest first, each with **Mark done**, **Edit** and **Delete**, and the done ones folded under **Done (N)**. The tab's count is only for resources to sort.
- **Topics bar:** every tab except Part II topics shows the syllabus as a left bar. Systems start collapsed and open on click, a filter box narrows the list, and hovering over a condition shows the same resources box beside the bar (move onto the box to use it; clicking the condition opens it as a full box). Hide it with ‹ and bring it back with the Topics tab on the left edge; it remembers which you chose. On the Settings pages it always starts hidden.
- **Internet Book of Critical Care** (`/textbooks/ibcc`, button on the Textbooks tab) shows IBCC chapters (Josh Farkas, emcrit.org) inside the app: the chapter list by system on the left (with a find box), the chapter's live page from emcrit.org in a frame on the right, and **Open on emcrit.org ↗**. No IBCC text is copied into the app or the bucket, so it needs a connection and isn't available offline, and it's open to everyone signed in (no textbook permission needed). The chapter list is `src/data/ibcc-chapters.json`, built from IBCC's contents page by `python3 scripts/build_ibcc_index.py`; `python3 scripts/build_ibcc_topic_links.py` then matches chapters to syllabus topics by name (hand fixes in its `EXTRA`/`SKIP`) into `src/data/ibcc-topic-links.json`, which adds an IBCC section with **Open in app →** links to topic boxes. `?ch=<slug>` opens a chapter; without it the reader opens the last chapter read on this device.
- **Treatment guidelines** lists the leading guideline for each high-yield Part II topic by system (South African ones marked), from `src/data/guidelines.json`, plus your own links of type Treatment guidelines. Guidelines with a PDF in the bucket (`guidelines/<id>.pdf`) get **📄 Read PDF**, which opens it in the browser's viewer. The PDFs follow the textbooks' permission (`storage.rules`). To fill the bucket: on your computer run `python3 scripts/download_guideline_pdfs.py` (saves to git-ignored `docs/guidelines/` from publisher pages and Europe PMC open-access copies, and lists what it couldn't get in `docs/guidelines/_missing.md`), then, signed in as the owner, press **⬆️ Upload PDFs** on the tab and pick all the files. **＋ Attach PDF** on a card uploads one you saved by hand. The script downloads with curl.
- **Textbooks** reads Harrison's, Kumar & Clark, Talley & O'Connor's *Examination Medicine* (9th ed.) and the SAASP *Guide to Antibiotic Prescribing for Adults in South Africa, 2026* with PDF.js, opened at a given PDF page with `?page=` (the links from topic boxes, search and history do this). The PDFs are in the private Firebase Storage bucket under `books/`; the app finds each book's file there by name ("harrison", "kumar", "talley", "saasp"; see `src/lib/textbooks.ts`, where `storagePath` pins an exact file). Online, the reader loads only the parts of the file it needs, as you (Firebase ID token, so `storage.rules` decide), so opening page 1100 of Kumar & Clark fetches about 2 MB of its 60 MB. **Download for offline** (next to the book buttons) keeps the whole book on this device (Cache API, with `navigator.storage.persist()`), shows its size and has a **Remove** button; the reader then opens that copy, also offline once the app is loaded. Only pages near the screen are drawn. The reader has page jump and zoom; there's no text selection or find-in-page (use the search box). **Read mode** (button above the reader) shows only the book, filling the window, with no header, topics bar or player; it keeps your page, stays on until you leave it (Esc or the button at the bottom right), and has a full-screen button to hide the browser bars too.
  **Bucket CORS (once):** the reader fetches the PDFs from the browser with `Range` and `Authorization` headers, which the bucket must allow. New `*.firebasestorage.app` buckets have no CORS setting, and the reader then shows "Couldn't fetch the book (check the bucket's CORS setting…)". Apply `cors.json` (in this repo) from Cloud Shell or any machine with gcloud signed in:

  ```bash
  gcloud storage buckets update gs://fcp-study-app.firebasestorage.app --cors-file=cors.json
  ```

  Check it with `gcloud storage buckets describe gs://fcp-study-app.firebasestorage.app --format="default(cors_config)"`. Origin `*` is fine here: every read still needs your Firebase sign-in, and the rules allow only you.

  A search box finds pages in both books (or one) as you type: every word must be on the page, "quotes" match a phrase, and clicking a result opens the reader at that page. The search runs on your device, not the server: **Download search index** (next to the book buttons, about 58 MB, once per device) copies the full-text index from the bucket's `index/` folder into the browser's private storage, where SQLite (WebAssembly, in a background worker) searches it, also offline. When the index in the bucket is rebuilt, an **Update** link appears; **Remove** deletes it from the device. The index holds the books' text, so it's git-ignored and never part of the deployed app. Build it on your computer whenever you add or replace a PDF (needs poppler's `pdftotext`: `brew install poppler`; takes about 30 seconds), then upload `db/textbook_search.sqlite` to `index/` in Firebase Storage (the app uses the first `.sqlite` file there):

  ```bash
  python3 scripts/build_textbook_index.py
  ```
- **Chapters** (button above the reader) lists every chapter of the selected book, grouped by part and section: 505 in Harrison's, 31 in Kumar & Clark, 16 in Talley & O'Connor, 21 in the SAASP guide. Mark each chapter's importance (High, Medium, Low or None; click again to clear) and whether you've not started, are reading or have finished it. Filter by importance, status or title; a summary shows how many you've finished, overall and per importance. Clicking a chapter opens the reader at its first page. The lists are in `src/data/chapters.json`, made from the PDFs' bookmarks by `node scripts/build_chapter_lists.mjs` (titles and page numbers only; the SAASP PDF has no bookmarks, so its chapters are typed into that script).
- **Last read**: while you read, the page you're on is saved (at most every 5 seconds, and when you leave). The Textbooks tab shows "Last read" for each book (chapter and page, click to go back), and a book opened without a `?page=` opens where you left off.

## Resources database

`db/fcp_resources.sqlite` links every Part II syllabus topic to its resources, and holds your review history. Update it after changing any of the source files in `docs/`:

```bash
python3 scripts/build_resources_db.py
```

**The app reads the reference data from JSON, not from this database.** After updating the database, the script runs `scripts/export_reference_json.py`, which writes the topics, textbook references and podcast references (never your reviews) to `src/data/reference/` (`topics.json`, `textbook-refs.json`, `podcast-refs.json`). Commit those files: they are bundled with the app and read by `src/lib/resources/reference.ts`, so the deployed app doesn't need the SQLite file for them. They hold only titles, page numbers, ids, short index notes, podcast metadata and links, no textbook text (the repo is public). Topic ids are the same as `topics.id`. The database is still used for your review history until that moves to Firestore. To re-export without rebuilding: `python3 scripts/export_reference_json.py`.

| Table | One row per | Key columns |
|---|---|---|
| `topics` | syllabus topic | `name`, `chapter` (e.g. Cardiology), `category` (presentation, must_know, must_recognise, procedure, interpretation, topic) |
| `textbook_refs` | Harrison's, Kumar & Clark or SAASP guide reference for a topic | `book`, `ref_type` (`chapter` or `mention`), chapter, book pages, PDF pages |
| `podcast_episodes` | podcast episode | `podcast`, `title`, `date`, `url`, `tags` |
| `podcast_refs` | episode that addresses a topic | `topic_id`, `episode_id`, `matched_term` |
| `review_events` | time you reviewed a topic | `topic_id`, `depth` (brief, medium, thorough), `reviewed_on` (YYYY-MM-DD), `notes` |
| `review_schedule` | topic with a planned review | `topic_id`, `next_review_on` |

The script updates the database in place and never deletes it:

- **Topics keep their ids.** A topic is matched on its syllabus section, category and name (some tests are listed twice in a section, as a procedure and under interpretation). New syllabus topics are added. Topics that leave the syllabus are removed, unless you have reviews for them.
- **`textbook_refs`, `podcast_episodes` and `podcast_refs` are rebuilt from `docs/`.** A book's references are only replaced when its page map is there, so a missing `docs/fcp-part-2-kumar-clark-pages.md` keeps the Kumar & Clark references already in the database rather than wiping them.
- **`review_events` and `review_schedule` are yours.** The script only creates them if they're missing.

The `topic_resource_counts` view gives the number of references per topic. Harrison's references come from `docs/fcp-part-2-harrison-pages.md`: the main chapters are `chapter`, and the extra index pages are `mention`. Kumar & Clark references come from `docs/fcp-part-2-kumar-clark-pages.md`, which only covers conditions, not procedures. SAASP guide references (`book` = `SAASP 2026`) come from `docs/fcp-part-2-saasp-pages.md`, written in the Harrison format; it lists only the ~30 infection-related topics the guide covers. Talley & O'Connor references (`Talley & O'Connor 9e`) come from `docs/fcp-part-2-talley-pages.md` (same format; long-case and short-case sections, PDF page = printed page + 21). A reference spanning 3 or more pages counts as `chapter` (a dedicated chapter or section), and shorter ones count as `mention`. Episodes are matched to a topic when the episode title contains the topic's name, a US spelling of it, or a common synonym (listed in the script), so check `matched_term` when a match looks odd.

## Review history

Every resources box (click a condition, or hover it in the topics bar) has a **Your reviews** section: log a review as brief, medium or thorough on a date, see past reviews (hover one to delete it), and set the date of the next review (or +3 days / +1 week / +1 month).

It's stored in Firestore (`reviewEvents` and `reviewSchedule`, see [Firebase](#firebase)), keyed on the stable topic ids from `src/data/reference/topics.json`. Older reviews in the `review_events` and `review_schedule` tables of `db/fcp_resources.sqlite` are copied over by the one-time import.

## Your data in data/

The app no longer uses anything in `data/`. `data/uploads.sqlite` and `data/uploads/` (old uploads), `data/history.sqlite`, `data/playlist.sqlite` and `data/priority-topics.json` (and the review tables in `db/fcp_resources.sqlite`) are only read by the one-time import below. Keep them until you've run it and checked your data in the app.

## Firebase

The app is moving to Firebase (project `fcp-study-app`). Sign-in, the security rules, your study data in Firestore, the textbooks and uploads in Storage, server-side checks and the installable app are in place; going live on App Hosting is the last step (see [Going live](#going-live)).

- **Signing in:** the app shows a "Sign in with Google" screen until you sign in. Locally, run `npm run dev` and sign in at http://localhost:3000 (`localhost` is an authorised domain in Firebase Auth by default). Your photo, name and **Sign out** are at the top right. The web config is in `src/lib/firebase/config.ts`; it isn't secret.
- **Who gets in:** see [Access for other people](#access-for-other-people). The owner (`NEXT_PUBLIC_OWNER_UID`, in `.env.local` locally and `apphosting.yaml` on App Hosting) always does; find a UID in the Firebase console under Authentication → Users.
- **Security rules:** `firestore.rules` (each person only under their own `/users/{uid}/…`, and only once approved; access requests under `/access/{uid}`) and `storage.rules` (files under `uploads/{uid}/` only in your own folder and at most 25 MB; `books/` and `index/` for the owner and people allowed to read the textbooks), both deny everything else. `firebase.json` and `.firebaserc` point the Firebase CLI at them: `firebase deploy --only firestore:rules,storage`.
- **Owner UID:** `BJmncRojHCWie8a5Lr2kRVrurtF3` (not a secret) is set in `firestore.rules`, `storage.rules` and `apphosting.yaml`. If it ever changes, update all three and redeploy the rules. For local dev put `NEXT_PUBLIC_OWNER_UID=BJmncRojHCWie8a5Lr2kRVrurtF3` in `.env.local`.
- **Server routes check who's asking.** The app's two remaining API routes (`/api/topics/resources` for the topic boxes, `/api/podcasts/audio` to find an episode's audio file) need a Firebase ID token (`Authorization: Bearer …`, sent by `authFetch` in `src/lib/firebase/auth-fetch.ts`), verified with firebase-admin (`requireAccess` in `src/lib/firebase/admin.ts`). The owner passes; anyone else passes if their `access/{uid}` says approved, which the server reads from Firestore's REST API with that user's own token (the rules let each user read their own request), so no service-account key is needed. Answers are remembered for a minute per server instance, so a revoke takes up to a minute to reach these two routes (Firestore and Storage see it at once). Without a valid token they answer 401 (403 for an account without access). The pages themselves hold no private data: everything is loaded in the browser through Firestore and Storage, behind the rules.
- **Instant-navigation check:** `experimental.instantInsights.validationLevel` stays at `manual-warning` in `next.config.ts`. The pages only render after sign-in, in the browser (AuthGate), so the dev check would flag every route as "dropped". Revisit if auth ever moves to the server.

### Access for other people

Anyone with the app's link can sign in with Google and ask for access; you decide on the **Access** tab, which only you see.

1. They open the app and sign in. Instead of the app they see **Request access**, with their Google name and email and an optional message. Sending it creates `access/{their uid}` with status `pending`.
2. The Access tab shows a count of waiting requests. Each request has **Approve** and **Deny**; an approved person has **Revoke**; a denied or revoked one has **Approve** and **Remove request** (they can then ask again).
3. Once approved, their screen opens the app by itself. They get their own empty space: everything they save goes under `users/{their uid}/` (reviews, review list, history, playlist, uploads under `uploads/{their uid}/` in Storage, …), the same paths as yours, so nothing needs setting up per person. The rules stop anyone reading anyone else's data, you included (you'd see it only in the Firebase console).
4. **Can read textbooks** (per person, off by default): the PDFs in `books/` and the search index in `index/` are your copies, so others see "Textbooks aren't shared with your account" on the Textbooks tab until you tick it. Everything else (topics, podcasts, page references in topic boxes) works for them either way.

| `access/{uid}` field | |
|---|---|
| `email`, `displayName`, `photoURL` | from their Google account when they asked (the rules check the email against their sign-in) |
| `message` | what they wrote, up to 1000 characters, or null |
| `status` | `pending`, `approved`, `denied` or `revoked` |
| `requestedAt`, `decidedAt` | server timestamps |
| `canReadBooks` | `true` if they may read the textbooks |
| `canUseStudy`, `canUseWard`, `canUseLife` | which modules they may use (missing: FCP Study only) |

The requester may only create their own document, once, as `pending` with the fields above; only the owner can change or delete it. The code is in `src/lib/access/` and `src/components/auth/AuthGate.tsx` (the screens) and `src/components/access/AccessAdmin.tsx` (the tab).

**Deploying the rules:** this needs `firebase deploy --only firestore:rules,storage --project fcp-study-app` once after merging. `storage.rules` reads `access/{uid}` from Firestore (cross-service rules), so the first deploy asks to give the Storage service agent permission to read Firestore: accept it (or in the console, Storage → Rules shows the same prompt). Until the new rules are deployed, approved people get "permission denied" everywhere.

### Modules

The owner chooses on the Access tab whether each person has **FCP Study**, **Ward Management**, **Life Admin** or several of them (`canUseStudy`, on unless switched off, and `canUseWard` and `canUseLife`, off unless switched on, in `access/{uid}`). `firestore.rules`, `storage.rules` and the API routes check it too. Visitors only get FCP Study. In Ward Management everyone has their own list (**My patients**), which nobody else, the owner included, can see in the app.

**Firms** share a patient list. Anyone with Ward Management can create a firm (they become its admin) or ask to join one; until an admin of the firm accepts them, they see only its name. The app's owner can also add people with Ward Management to a firm they're an admin of, without them asking. Accepted members see and can change all of the firm's patients. Each firm is a tab on the board; **Move** on a patient's card puts them on another list. Admins can accept, decline, remove and promote people, and mark each as student, intern, reg or consultant. The last admin can't leave before promoting someone. A firm can't be deleted: an admin can archive it, which hides it from everyone, and restore it under 👥 Firms. The code is in `src/lib/ward/firms.ts`; the limits are in `firestore.rules`, so firms only work once those are deployed.

**Their own addresses:** Ward Management is at `/ward` and Life Admin at `/life` on any address of the app. An address whose first part is `ward` or starts with `ward-` (e.g. `ward.example.com`) also opens on Ward Management, and the same goes for `life` (`redirects` in `next.config.ts`). To add one: Firebase console → App Hosting → the backend → Settings → Add custom domain, then add the same address under Authentication → Settings → Authorized domains, or Google sign-in is refused there. Opened there, each installs as its own app (`public/ward.webmanifest`, `public/life.webmanifest`).

**Patient details:** they're kept in Firestore only, sticker pictures included (`src/lib/ward/sticker.ts`), not in the Storage bucket in the US. Firestore also keeps a copy in the browser for offline use, which stays on the device after signing out, so use it on your own, locked devices.

### Installable app and offline

The app is a PWA: in Chrome or Edge use **Install** in the address bar (on Android: ⋮ → **Add to Home screen**; on iPhone, Safari's Share → **Add to Home Screen**). It opens in its own window, starting on Topics.

- `src/app/manifest.ts` is the web app manifest; the icons are in `public/icons/`.
- `public/sw.js` is a small service worker (registered by `src/components/ServiceWorker.tsx`, production builds only). On install it saves every tab's page and the build files they load. Pages are network first, falling back to the saved copy offline; build files, icons and the PDF.js and SQLite files are cache first. It never caches the API routes, React Server Component requests, or anything from another origin (Firebase Auth, Firestore, Storage), so book PDFs, the search index and uploads stay in their own device stores (Download for offline, Download search index). Bump `VERSION` in `sw.js` to clear what an older worker cached.
- Offline, the app opens and you stay signed in (Firebase Auth keeps your session on the device); Firestore serves your data from its offline cache, downloaded books and the search index work, and topic boxes and podcasts need the network.

### Your data in Firestore

Everything you save is under `users/{uid}/` (the rules allow nothing else), written from the browser with the Firestore SDK as the signed-in user. Firestore keeps an offline cache in the browser (IndexedDB, shared by open tabs): the app works offline, and changes made offline are sent when you're back online. Topic ids are the stable ids from `src/data/reference/topics.json`.

| Path | One document per | Fields |
|---|---|---|
| `reviewEvents/{id}` | review you logged | `topicId`, `depth` (brief, medium, thorough), `reviewedOn` (YYYY-MM-DD), `notes`, `createdAt` (ISO) |
| `reviewSchedule/{topicId}` | topic with a planned review | `nextReviewOn` (YYYY-MM-DD), `updatedAt` |
| `state/priorities` | (one document) | `items`: the review list in order (`id`, `title`, `notes`, `priority`, `syllabusTopic`, `done`, `createdAt`, `updatedAt`), `updatedAt` |
| `history/{id}` | topic opened, textbook page opened or podcast listened to | `kind` (topic, textbook, podcast), `occurredAt` (ISO, orders the list), `source`, then the topic, book or episode details as before (`topicId`, `topicName`, `chapter`, `bookSlug`, `pdfPage`, `bookChapter`, `episodeId`, `startSeconds`, `endSeconds`, …) |
| `state/player` | (one document) | `playlist`: the up-next queue in order (episode details + `addedAt`), `lastEpisodeId`, `rate`, `updatedAt` |
| `uploads/{uploadId}` | resource you added | `kind` (file, voice, link, podcast; missing means file), `status` (inbox, sorted; missing means sorted if it has topics), `sortedAt`, `topicIds`, `topics` (id, name, chapter, category; may be empty), `title`, `notes`, `containsPii`, `createdAt`, `updatedAt`; files: `fileName`, `contentType`, `size`, `storagePath`, `bucket`, `source` (file, camera); voice notes: the same file fields plus `durationSeconds`; links and podcasts: `url`; podcasts: `podcastName`, `episodeName` |
| `featureRequests/{id}` | idea for the app | `title`, `details`, `status` (open, done), `createdAt`, `doneAt`, `updatedAt` |
| `chapterProgress/{bookSlug}__{chapterId}` | textbook chapter you've marked | `bookSlug`, `chapterId` (the chapter number), `importance` (high, medium, low, none; null until set), `status` (not_started, in_progress, finished), `updatedAt` |
| `wardPatients/{id}` | patient in Ward Management | `firstName`, `surname`, `folderNumber`, `birthDate` (YYYY-MM-DD or null), `ward`, `stickerAt` (when the picture was added, or null), `team` (who's seeing them: a name for `student`, `intern` and `reg`, each optional), `description`, `flags` (true for each that's ticked: `sick`, `discharge`, `placement`, `outlier`), `checks` (`clerked`, `reviewed` and `consultant`, each with `doneAt`, `doneBy` and `log`, as for work; `clerked` also the `level` of who did it), `seen`: per day (YYYY-MM-DD) its `doneAt`, `doneBy` and `log`, as for work, `pictures`: per picture id its `addedAt` and `addedBy`, `work`: per item id its `kind` (bloods, radiology, procedure, discharge, other), `text`, `due` (YYYY-MM-DD or null), `repeat`, `nextId`, `timing` (procedures: emergency, morning, anytime), `level` (who it's for: student, intern, reg, consultant, or null), `createdAt`, `doneAt` and `doneBy` (when it was done and by whom, which can be changed), `log` (what was really marked: per line `what` done, undone or changed, `at`, `by`, `uid`, and for a change the new `doneAt` and `doneBy`); `createdAt`, `left` (`how` discharged or demised, `on` YYYY-MM-DD, `followUp`: null or its `kind` (clinic, mopd, results), `on`, `doneAt`, `doneBy` and `log`; null while on a ward; older patients have `dischargedAt` instead), `leftNotes` (notes about the discharge), `deleted` (once deleted: `at` and `by`; each item of `work` can have it too) |
| `wardPatients/_/order/{firmId}` | your order of a firm's patients (`own` for your own list) | `ids` |
| `wardNames/{key}` | ward you've used | `name`, `count` (how often you chose it, for the order in the ward list) |
| `lifeAdmin/{id}` | item in Life Admin | `text`, `parentId` (the item whose list it's in, or null), `due` (YYYY-MM-DD or null), `repeat` (1d, 2d, 3d, 1w, 2w, 1m or null; only used at the top), `order` (place in its list, once dragged), `permanent` (at the top: never done itself), `nextId` (once done: the next one it added), `pictureId`, `createdAt`, `doneAt`, `deleted` (once deleted, with its list: `at` and `by`) |
| `lifePictures/{id}` | picture of a Life Admin item (its `pictureId`) | `image` (JPEG bytes, at most 700 KB) |
| `wardStickers/{patientId}`, `wardStickers/{patientId}_{pictureId}` | sticker picture; each other picture of a patient | `image` (JPEG bytes, at most 700 KB) |
| `notifications/seen` | (one document) | `ids`: the notifications you've seen, at most the last 2000 |
| `state/reader` | (one document) | `books`: per book slug, where you were: `page` (PDF page), `chapterId`, `at` (ISO) |
| `episodes/{episodeKey}` | episode you've played | episode details, `positionSeconds` (where you stopped), `durationSeconds`, `finishedAt`, `updatedAt`. `episodeKey` is the episode id URI-encoded (ids contain a URL) |

The order someone dragged the items at the top in is `lifeAdmin/_/settings/order` (`ids`).

Life Admin groups are in `lifeLists/{listId}` (`name`, `owner`, `ownerName`, `emails` of everyone in it, `createdAt`, `archived`: null or `at` and `by`), with `items/{id}` and `pictures/{id}` like `lifeAdmin` and `lifePictures` above. One without a `name` holds a single item shared by itself, how sharing worked at first.

### Reading photos of patient lists

`src/lib/ward/scan/` does it all in the browser:

1. `ocr.worker.ts` runs PaddleOCR's small models (`public/ocr-models/`) with ONNX Runtime, whose WebAssembly file is copied to `public/ocr/` on `npm install`. `ocr.ts` finds the pieces of text and reads each into words, with their place and how sure it is.
2. `readPatients.ts` sorts the words into patients: for a list by the headings above them, for stickers by labels such as "Folder:". It's plain code without AI, so it can't make up a patient, but a word can be misread.
3. `ScanDialog.tsx` shows them to check.

`npm test` checks it on made-up lists (`examples/`: what was read on each picture, and the right answers). `node scripts/make_scan_examples.mjs <folder>` draws the pictures, straight and as if photographed. To support another list, add its headings to `HEADINGS` in `readPatients.ts`. Never test with real patients.

### Push notifications

They use Web Push, with no other service to set up. The browser tells `/api/push/send` what you did in a group or firm once it's saved; the server checks that in Firestore and sends the pushes (`src/lib/push/server.ts`), with App Hosting's own service account (`firebase-app-hosting-compute`), which needs to read and write Firestore. Two collections are only for the server, and `firestore.rules` keeps every browser out: `push/{uid}` (`email`, `choices`, `devices`, `endpoints`) and `server/webPush`, the key pair the pushes are signed with. The server makes that pair on first use. Don't delete it: every device would have to be switched on again. What the server doesn't know yet is kept on the device (`localStorage`, `push-to-tell`) for a day, so if a phone stops the app too early, or there's no connection, the push goes when the app is next open and online (`src/lib/push/tell.ts`). An open copy of the app from before an update reloads when you come back to Ward Management or Life Admin, unless you're busy with something (`src/components/FreshVersion.tsx`).

Firms are outside `users/{uid}/`, because they're shared: `firms/{firmId}` (`name`, `createdBy`, `createdAt`, `archived`: null or `at` and `by`), `firms/{firmId}/members/{uid}` (`name`, `email`, `role` admin or member, `status` pending or active, `level` student, intern, reg, consultant or null, `createdAt`), and `firms/{firmId}/patients/{id}` and `stickers/{patientId}` with the same fields as `wardPatients` and `wardStickers`.

Positions are kept per episode (not just for the current one) because the player resumes any episode where you left it. While playing, your place is saved every 15 seconds and when you pause, finish, switch episode or hide the tab, so about four writes a minute of listening.

The code is in `src/lib/firebase/firestore.ts` (setup, `users/{uid}` paths) and one `client.ts` per feature: `src/lib/reviews/`, `src/lib/priorities/`, `src/lib/history/`, `src/lib/playlist/`, `src/lib/uploads/`, `src/lib/chapters/`.

### Daily backup

Every day at 18:00 South African time, each firm's admins get its patients as a PDF by email (name, folder number, birthdate, ward, sticker, description, what's ticked about them, whether they're clerked and reviewed, who's seeing them, the days they were seen, ward work, discharge and follow-up), to read without the app. The same file goes to a bucket of its own, apart from the database and the app. An admin of a firm can switch the email off, download the file or email it to themselves under **👥 Firms**; other pictures than the sticker aren't in it. A firm without patients gets none. Your own list ("My patients") isn't backed up. The code is in `src/lib/backup/` and `/api/backup`; how the latest one went is in `backups/{firmId}`, which only the server reads and writes.

It needs these, once:

1. **An address to send from**: on the app's Firms window, **Set up sending** (only the app's owner sees it) takes a Gmail address and an [app password](https://myaccount.google.com/apppasswords) for it. They're kept in `server/mail` in Firestore, which no browser can read.
2. **The bucket and the clock**, in [Cloud Shell](https://console.cloud.google.com/?cloudshell=true&project=fcp-study-app). The bucket is in Belgium, so patients' details leave South Africa (POPIA). It deletes files after 30 days, and the app may only add files to it. Cloud Scheduler calls `/api/backup/run` at 18:00, and at 18:15 and 18:30 for what failed; each backup still goes out once.

```bash
gcloud config set project fcp-study-app
gcloud storage buckets create gs://fcp-study-app-ward-backups --location=europe-west1 --uniform-bucket-level-access --public-access-prevention
echo '{"rule":[{"action":{"type":"Delete"},"condition":{"age":30}}]}' > lifecycle.json
gcloud storage buckets update gs://fcp-study-app-ward-backups --lifecycle-file=lifecycle.json
gcloud storage buckets add-iam-policy-binding gs://fcp-study-app-ward-backups --member=serviceAccount:firebase-app-hosting-compute@fcp-study-app.iam.gserviceaccount.com --role=roles/storage.objectCreator
gcloud services enable cloudscheduler.googleapis.com
gcloud scheduler jobs create http ward-backup --location=europe-west1 --schedule="0,15,30 18 * * *" --time-zone="Africa/Johannesburg" --uri="https://github-repo-backend--fcp-study-app.europe-west4.hosted.app/api/backup/run" --http-method=POST --attempt-deadline=300s
gcloud firestore databases describe --format="value(locationId)"
```

The last line shows where the database is: it should be `africa-south1`.

### One-time import of your local data

`/dev/import` copies your reviews, review list, history, playlist, podcast positions, last episode and speed from the local files into your account, and uploads your old resources' files to Storage with their details. It only exists under `npm run dev` (`page.dev.tsx` is only a page in dev; production builds don't have the route). The dev server reads the files, and your signed-in browser writes them to Firestore, so no service-account key is needed.

1. `npm run dev`, open http://localhost:3000 and sign in with Google.
2. Go to http://localhost:3000/dev/import. The table shows what's in the local files and what's in Firestore now.
3. Click **Import into Firestore**. The "after" column should then match or exceed the local files.
4. Check the Reviews, Priority topics, History, Playlist and Add resource tabs.

Running it again is safe. Imported reviews and history entries get fixed ids (`sqlite-<row id>`) and planned reviews and episodes are keyed on topic and episode ids, so a second run overwrites the same documents. The review list and playlist keep what's already in your account and add the local items it doesn't have. Old uploads get fixed ids too (`sqlite-<row id>`); one already in your account is skipped, so files aren't uploaded twice. Files over 25 MB are listed as problems and not imported. The local files aren't changed.

## Going live

App Hosting builds from GitHub (the backend is connected to this repo). Nothing in the build reads `data/` or `db/`: the only files the server reads at run time are `docs/fcp-part-2-syllabus.md` and `docs/podcast_topics.md` (committed), and the reference data is committed JSON. To go live:

1. Merge the Firebase branches into `main` (or whichever branch the App Hosting backend rolls out from) and push. App Hosting starts a rollout; follow it in the Firebase console under App Hosting.
2. Deploy the rules if they changed: `firebase deploy --only firestore:rules,storage --project fcp-study-app`.
3. Set the bucket's CORS once (see Textbooks above): `gcloud storage buckets update gs://fcp-study-app.firebasestorage.app --cors-file=cors.json`.
4. Upload the books to `books/` and `db/textbook_search.sqlite` to `index/` in Storage, if they aren't there yet.
5. Open the backend's URL (`https://<backend>--fcp-study-app.<region>.hosted.app`). If "Sign in with Google" fails with `auth/unauthorized-domain`, add that host under Authentication → Settings → Authorized domains (Firebase's docs don't say whether App Hosting adds it for you, so check the list after the first rollout).
6. Sign in, then run nothing else: `/dev/import` only exists in `npm run dev`, so do the one-time import locally before or after (it writes to the same Firestore).
7. Install it on your phone and computer (see [Installable app and offline](#installable-app-and-offline)).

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
