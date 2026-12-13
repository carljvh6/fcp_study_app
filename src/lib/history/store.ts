import "server-only";
import { openResourcesDb } from "@/lib/resources/db";
import { listTextbooks } from "@/lib/textbooks";
import { openUserDb } from "@/lib/userdb";
import type { HistoryEvent, HistoryInput, HistoryKind } from "./types";

/**
 * data/history.sqlite: one row per thing you did. Topic details are copied into the row (as well
 * as topics.id from db/fcp_resources.sqlite), so the history still reads right if the syllabus
 * changes. SQLite can't enforce a foreign key across two database files.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS history_events (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('topic', 'textbook', 'podcast')),
  occurred_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  source TEXT,                -- where in the app it happened: topics, sidebar, reviews, search...
  -- topic opened (topic_id is topics.id in db/fcp_resources.sqlite)
  topic_id INTEGER,
  topic_name TEXT,
  chapter TEXT,
  category TEXT,
  syllabus_section TEXT,
  -- textbook opened
  book_slug TEXT,
  book_title TEXT,
  pdf_page INTEGER,
  book_chapter TEXT,          -- the book's chapter that page is in, from the page maps
  -- podcast listened to
  episode_id TEXT,
  show TEXT,
  show_name TEXT,
  episode_title TEXT,
  episode_link TEXT,
  episode_date TEXT,
  start_seconds REAL,         -- where you were in the episode when it started
  end_seconds REAL            -- the furthest point reached in this listen
);
CREATE INDEX IF NOT EXISTS history_events_time ON history_events(occurred_at);
CREATE INDEX IF NOT EXISTS history_events_kind ON history_events(kind, occurred_at);
`;

const db = () => openUserDb("history.sqlite", SCHEMA);

/** Opening the same thing again within this many seconds (a reload, say) isn't a new event. */
const REPEAT_WINDOW_SECONDS = 60;

function recentDuplicate(kind: HistoryKind, column: string, value: unknown, extra = "") {
  return db()
    .prepare(
      `SELECT id FROM history_events
       WHERE kind = ? AND ${column} IS ? ${extra}
         AND occurred_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?)
       ORDER BY id DESC LIMIT 1`,
    )
    .get(kind, value, `-${REPEAT_WINDOW_SECONDS} seconds`) as { id: number } | undefined;
}

/** Book chapter containing a PDF page, from the textbook page maps. */
function bookChapterFor(bookTitle: string, pdfPage: number) {
  const book = /harrison/i.test(bookTitle) ? "Harrison 22e" : "Kumar & Clark 9e";
  const row = openResourcesDb()
    .prepare(
      `SELECT chapter_number, chapter_title FROM textbook_refs
       WHERE book = ? AND ref_type = 'chapter' AND chapter_title IS NOT NULL
         AND pdf_page_start <= ? AND coalesce(pdf_page_end, pdf_page_start) >= ?
       ORDER BY coalesce(pdf_page_end, pdf_page_start) - pdf_page_start
       LIMIT 1`,
    )
    .get(book, pdfPage, pdfPage) as { chapter_number: string | null; chapter_title: string } | undefined;
  if (!row) return null;
  return row.chapter_number ? `Ch ${row.chapter_number} ${row.chapter_title}` : row.chapter_title;
}

/** Record something you did. Returns the row id (also for a repeat folded into an earlier row). */
export async function logHistory(input: HistoryInput): Promise<number | null> {
  const source = input.source?.slice(0, 40) ?? null;

  if (input.kind === "topic") {
    const topic = openResourcesDb()
      .prepare("SELECT id, name, chapter, category, syllabus_section FROM topics WHERE id = ?")
      .get(input.topicId) as
      | { id: number; name: string; chapter: string; category: string; syllabus_section: string }
      | undefined;
    if (!topic) return null;
    const repeat = recentDuplicate("topic", "topic_id", topic.id);
    if (repeat) return repeat.id;
    return Number(
      db()
        .prepare(
          `INSERT INTO history_events (kind, source, topic_id, topic_name, chapter, category, syllabus_section)
           VALUES ('topic', ?, ?, ?, ?, ?, ?)`,
        )
        .run(source, topic.id, topic.name, topic.chapter, topic.category, topic.syllabus_section).lastInsertRowid,
    );
  }

  if (input.kind === "textbook") {
    const book = (await listTextbooks()).find((b) => b.slug === input.bookSlug);
    if (!book) return null;
    const page = input.pdfPage != null && Number.isInteger(input.pdfPage) && input.pdfPage > 0 ? input.pdfPage : null;
    const repeat = recentDuplicate("textbook", "book_slug", book.slug, `AND pdf_page IS ${page ?? "NULL"}`);
    if (repeat) return repeat.id;
    return Number(
      db()
        .prepare(
          `INSERT INTO history_events (kind, source, book_slug, book_title, pdf_page, book_chapter)
           VALUES ('textbook', ?, ?, ?, ?, ?)`,
        )
        .run(source, book.slug, book.title, page, page ? bookChapterFor(book.title, page) : null).lastInsertRowid,
    );
  }

  const repeat = recentDuplicate("podcast", "episode_id", input.episodeId);
  if (repeat) return repeat.id;
  const start = Number.isFinite(input.positionSeconds) ? input.positionSeconds! : 0;
  return Number(
    db()
      .prepare(
        `INSERT INTO history_events (kind, source, episode_id, show, show_name, episode_title, episode_link,
                                     episode_date, start_seconds, end_seconds)
         VALUES ('podcast', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        source,
        input.episodeId.slice(0, 500),
        input.show.slice(0, 100),
        input.showName.slice(0, 200),
        input.title.slice(0, 500),
        input.link.slice(0, 1000),
        input.date.slice(0, 20),
        start,
        start,
      ).lastInsertRowid,
  );
}

/** Move a listen's end point forward as you keep listening. */
export function updateListen(id: number, positionSeconds: number) {
  if (!Number.isFinite(positionSeconds) || positionSeconds < 0) return;
  db()
    .prepare(
      `UPDATE history_events SET end_seconds = max(coalesce(end_seconds, 0), ?)
       WHERE id = ? AND kind = 'podcast'`,
    )
    .run(positionSeconds, id);
}

export function listHistory(limit = 2000): HistoryEvent[] {
  const rows = db()
    .prepare("SELECT * FROM history_events ORDER BY occurred_at DESC, id DESC LIMIT ?")
    .all(limit) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: r.id as number,
    kind: r.kind as HistoryKind,
    occurredAt: r.occurred_at as string,
    source: r.source as string | null,
    topicId: r.topic_id as number | null,
    topicName: r.topic_name as string | null,
    chapter: r.chapter as string | null,
    category: r.category as string | null,
    syllabusSection: r.syllabus_section as string | null,
    bookSlug: r.book_slug as string | null,
    bookTitle: r.book_title as string | null,
    pdfPage: r.pdf_page as number | null,
    bookChapter: r.book_chapter as string | null,
    episodeId: r.episode_id as string | null,
    show: r.show as string | null,
    showName: r.show_name as string | null,
    episodeTitle: r.episode_title as string | null,
    episodeLink: r.episode_link as string | null,
    episodeDate: r.episode_date as string | null,
    startSeconds: r.start_seconds as number | null,
    endSeconds: r.end_seconds as number | null,
  }));
}

export function countHistory() {
  return (db().prepare("SELECT count(*) AS n FROM history_events").get() as { n: number }).n;
}

export function deleteHistoryEvent(id: number) {
  db().prepare("DELETE FROM history_events WHERE id = ?").run(id);
}

export function clearHistory() {
  db().prepare("DELETE FROM history_events").run();
}
