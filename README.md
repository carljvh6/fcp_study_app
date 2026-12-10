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
| Priority topics | `/priorities` | `data/priority-topics.json` (local, git-ignored) |
| Reviews | `/reviews` | `review_events` and `review_schedule` in `db/fcp_resources.sqlite` |
| Podcasts | `/podcasts` | `docs/podcast_topics.md` + each show's RSS feed |
| Textbooks | `/textbooks` | PDFs in `docs/` with "Kumar" or "Harrison" in the name (local, git-ignored) |

- **Part II topics** lists each system from the syllabus with its "must know" and "must recognise"
  conditions, procedures and test interpretation. Search across everything. Click any condition
  to open a box with its Harrison's and Kumar & Clark chapters and mentions (each opens the PDF
  at that page in the Textbooks tab), the podcast episodes that cover it (play them in place),
  and buttons to add it to the top or bottom of your review list. The box reads
  `db/fcp_resources.sqlite` through `/api/topics/resources`. You can still add a whole topic too.
- **Priority topics** is the review list: add, edit, delete, reorder, set a priority, write notes
  and tick items off as reviewed. It's saved as JSON on your computer.
- **Reviews** shows everything you've logged. It has totals (topics reviewed, reviews by depth, reviews due now, reviews planned this week), the reviews due and planned (overdue in red), coverage per chapter, every reviewed topic (sortable, e.g. longest since last review), and the full review log (filter by chapter, name or depth; hover a row to delete it). Click any topic to open its box and log another review.
- **Podcasts** lists every Curbsiders, CPSolvers and CardioNerds episode with search and topic filters, and plays them in a player that stays open across tabs and remembers where you stopped. `/api/podcasts/audio` finds each episode's audio in the show's RSS feed (Audioboom's direct MP3 link for The Curbsiders).
- **Topics bar:** every tab except Part II topics shows the syllabus as a left bar. Systems start collapsed and open on click, a filter box narrows the list, and hovering over a condition shows the same resources box beside the bar (move onto the box to use it; clicking the condition opens it as a full box). Hide it with ‹ and bring it back with the Topics tab on the left edge; it remembers which you chose.
- **Textbooks** opens the textbook PDFs from `docs/` in the browser's built-in PDF viewer, at a given PDF page with `?page=`. **Read mode** (button above the viewer) shows only the PDF, filling the window, with no header, topics bar or player; it keeps your page, stays on until you leave it (Esc or the button at the bottom right), and has a full-screen button to hide the browser bars too.
  A search box finds pages in both books (or one) as you type: every word must be on the page, "quotes" match a phrase, and clicking a result opens the reader at that page. It searches `db/textbook_search.sqlite`, a full-text index of the PDFs' pages. The index holds the books' text, so like the PDFs it's git-ignored and lives only on your computer. Build it once, and again whenever you add or replace a PDF (needs poppler's `pdftotext`: `brew install poppler`; takes about 30 seconds):

  ```bash
  python3 scripts/build_textbook_index.py
  ```

## Resources database

`db/fcp_resources.sqlite` links every Part II syllabus topic to its resources, and holds your review history. Update it after changing any of the source files in `docs/`:

```bash
python3 scripts/build_resources_db.py
```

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

It's stored in `db/fcp_resources.sqlite`, linked to the `topics` table (see the tables above). The `topic_review_status` view gives each topic's review count, last review and depth, and next review:

```bash
sqlite3 db/fcp_resources.sqlite "SELECT chapter, name, review_count, last_reviewed_on, last_depth, next_review_on FROM topic_review_status WHERE review_count > 0 OR next_review_on IS NOT NULL;"
```

## Layout

- `src/app/` holds the routes. Each tab is its own route folder, such as `src/app/topics/`. The other tabs sit in the `src/app/(study)/` route group (the brackets keep it out of the URL), whose layout adds the Part II topics bar on the left (`src/components/topics/TopicSidebar.tsx`).
- `src/lib/nav.ts` lists the tabs shown in the header. To add a tab, create its route and add an entry here.
- `src/lib/priorities/` stores the review list (`store.ts`); `src/app/(study)/priorities/actions.ts` has the server actions that change it.
- `src/lib/textbooks.ts` and `src/app/api/textbooks/[slug]/route.ts` list and stream the PDFs.
- `src/lib/syllabus/` parses the syllabus Markdown into typed topics (`parse.ts`, `types.ts`) and loads the Part II file (`part2.ts`).
- `src/components/` holds shared UI: the tab bar and the topics browser.
- `docs/` holds the syllabi as Markdown. See [docs/README.md](docs/README.md).
