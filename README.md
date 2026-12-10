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

The topics tab reads the Part II syllabus Markdown at build time and lists each system with its
"must know" and "must recognise" conditions, procedures and test interpretation. You can search
across all topics and conditions.

## Layout

- `src/app/` holds the routes. Each tab is its own route folder, such as `src/app/topics/`.
- `src/lib/nav.ts` lists the tabs shown in the header. To add a tab, create its route and add an entry here.
- `src/lib/syllabus/` parses the syllabus Markdown into typed topics (`parse.ts`, `types.ts`) and loads the Part II file (`part2.ts`).
- `src/components/` holds shared UI: the tab bar and the topics browser.
- `docs/` holds the syllabi as Markdown. See [docs/README.md](docs/README.md).
