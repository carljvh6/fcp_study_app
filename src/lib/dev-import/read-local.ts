import "server-only";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { HistoryKind } from "@/lib/history/types";
import type { PriorityTopic } from "@/lib/priorities/types";
import type { ReviewDepth } from "@/lib/reviews/types";
import { MAX_UPLOAD_BYTES } from "@/lib/uploads/types";
import type { LocalData, LocalUpload } from "./types";

/**
 * Reads the old local data files for the one-time import into Firestore. Only the dev-only
 * /dev/import page calls this, and better-sqlite3 is loaded here on demand, so the deployed app
 * never loads it for this.
 */

// These reads are marked turbopackIgnore: this page only runs in dev, so the deployed app
// shouldn't trace (and ship) the files it reads.
const ROOT = process.cwd();
const FILES = {
  reviews: path.join(ROOT, "db", "fcp_resources.sqlite"),
  priorities: path.join(ROOT, "data", "priority-topics.json"),
  history: path.join(ROOT, "data", "history.sqlite"),
  playlist: path.join(ROOT, "data", "playlist.sqlite"),
  uploads: path.join(ROOT, "data", "uploads.sqlite"),
  uploadsDir: path.join(ROOT, "data", "uploads"),
};

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
/** SQLite's datetime('now') ("2026-12-10 19:24:18", UTC) or an ISO string, as ISO. */
const iso = (v: unknown) => {
  const s = str(v);
  if (!s) return new Date(0).toISOString();
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? `${s.replace(" ", "T")}.000Z` : s;
};

async function withDb<T>(file: string, problems: string[], fn: (all: (sql: string) => Row[]) => T, empty: T): Promise<T> {
  if (!existsSync(/*turbopackIgnore: true*/ file)) {
    problems.push(`${path.relative(ROOT, file)} not found: nothing to import from it.`);
    return empty;
  }
  const { default: Database } = await import("better-sqlite3");
  const db = new Database(/*turbopackIgnore: true*/ file, { readonly: true, fileMustExist: true });
  try {
    return fn((sql) => db.prepare(sql).all() as Row[]);
  } catch (err) {
    problems.push(`${path.relative(ROOT, file)}: ${err instanceof Error ? err.message : String(err)}`);
    return empty;
  } finally {
    db.close();
  }
}

export async function readLocalData(): Promise<LocalData> {
  const problems: string[] = [];

  const reviews = await withDb(
    FILES.reviews,
    problems,
    (all) => ({
      reviewEvents: all("SELECT id, topic_id, depth, reviewed_on, notes, created_at FROM review_events ORDER BY id").map((r) => ({
        docId: `sqlite-${r.id}`,
        topicId: Number(r.topic_id),
        depth: r.depth as ReviewDepth,
        reviewedOn: String(r.reviewed_on),
        notes: str(r.notes),
        createdAt: iso(r.created_at),
      })),
      reviewSchedule: all("SELECT topic_id, next_review_on, updated_at FROM review_schedule ORDER BY topic_id").map((r) => ({
        topicId: Number(r.topic_id),
        nextReviewOn: String(r.next_review_on),
        updatedAt: iso(r.updated_at),
      })),
    }),
    { reviewEvents: [], reviewSchedule: [] },
  );

  let priorities: PriorityTopic[] = [];
  if (existsSync(/*turbopackIgnore: true*/ FILES.priorities)) {
    try {
      const parsed = JSON.parse(await readFile(/*turbopackIgnore: true*/ FILES.priorities, "utf-8")) as { items?: PriorityTopic[] };
      priorities = Array.isArray(parsed.items) ? parsed.items : [];
    } catch (err) {
      problems.push(`data/priority-topics.json: ${err instanceof Error ? err.message : String(err)}`);
    }
  } else {
    problems.push("data/priority-topics.json not found: nothing to import from it.");
  }

  const history = await withDb(
    FILES.history,
    problems,
    (all) =>
      all("SELECT * FROM history_events ORDER BY id").map((r) => ({
        docId: `sqlite-${r.id}`,
        kind: r.kind as HistoryKind,
        occurredAt: iso(r.occurred_at),
        source: str(r.source),
        topicId: num(r.topic_id),
        topicName: str(r.topic_name),
        chapter: str(r.chapter),
        category: str(r.category),
        syllabusSection: str(r.syllabus_section),
        bookSlug: str(r.book_slug),
        bookTitle: str(r.book_title),
        pdfPage: num(r.pdf_page),
        bookChapter: str(r.book_chapter),
        episodeId: str(r.episode_id),
        show: str(r.show),
        showName: str(r.show_name),
        episodeTitle: str(r.episode_title),
        episodeLink: str(r.episode_link),
        episodeDate: str(r.episode_date),
        startSeconds: num(r.start_seconds),
        endSeconds: num(r.end_seconds),
      })),
    [],
  );

  const playlist = await withDb(
    FILES.playlist,
    problems,
    (all) => {
      const ref = (r: Row) => ({
        id: String(r.episode_id),
        show: String(r.show),
        showName: String(r.show_name),
        title: String(r.title),
        link: String(r.link),
        date: String(r.episode_date),
      });
      const state = all("SELECT episode_id, playback_rate FROM player_state WHERE id = 1")[0];
      return {
        episodes: all("SELECT * FROM episodes ORDER BY episode_id").map((r) => ({
          ...ref(r),
          positionSeconds: num(r.position_seconds),
          durationSeconds: num(r.duration_seconds),
          finishedAt: str(r.finished_at),
          updatedAt: iso(r.updated_at),
        })),
        playlist: all(
          "SELECT e.*, p.added_at FROM playlist_items p JOIN episodes e USING (episode_id) ORDER BY p.sort_key",
        ).map((r) => ({ ...ref(r), addedAt: iso(r.added_at) })),
        player: state ? { lastEpisodeId: str(state.episode_id), rate: Number(state.playback_rate) || 1 } : null,
      };
    },
    { episodes: [], playlist: [], player: null },
  );

  const uploadRows = await withDb(
    FILES.uploads,
    problems,
    (all) => {
      const links = all("SELECT resource_id, topic_id, topic_name, chapter, category FROM uploaded_resource_topics");
      return all("SELECT * FROM uploaded_resources ORDER BY id").map((r) => ({
        row: r,
        topics: links
          .filter((l) => l.resource_id === r.id)
          .map((l) => ({ id: Number(l.topic_id), name: String(l.topic_name), chapter: String(l.chapter), category: String(l.category) })),
      }));
    },
    [] as { row: Row; topics: LocalUpload["topics"] }[],
  );
  const uploads: LocalUpload[] = [];
  for (const { row, topics } of uploadRows) {
    const stored = String(row.stored_name);
    const size = Number(row.size_bytes);
    if (size > MAX_UPLOAD_BYTES) {
      problems.push(`data/uploads/${stored} (“${String(row.title)}”) is over ${MAX_UPLOAD_BYTES / 1024 ** 2} MB, the new limit: not imported.`);
      continue;
    }
    try {
      const bytes = await readFile(/*turbopackIgnore: true*/ path.join(FILES.uploadsDir, path.basename(stored)));
      uploads.push({
        docId: `sqlite-${row.id}`,
        fileName: String(row.original_name),
        contentType: String(row.mime_type),
        base64: bytes.toString("base64"),
        title: String(row.title),
        notes: str(row.notes),
        containsPii: Number(row.contains_pii) === 1,
        source: row.source === "camera" ? "camera" : "file",
        createdAt: iso(row.uploaded_at),
        topics,
      });
    } catch (err) {
      problems.push(`data/uploads/${stored}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return { ...reviews, priorities, history, ...playlist, uploads, problems };
}
