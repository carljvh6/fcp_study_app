import "server-only";
import Database from "better-sqlite3";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { listTextbooks } from "@/lib/textbooks";

/** Full-text index of the PDFs' pages, built by scripts/build_textbook_index.py (git-ignored). */
export const TEXTBOOK_INDEX_PATH = path.join(process.cwd(), "db", "textbook_search.sqlite");

/** Snippet markers around matched words, split apart again in the browser. */
export const MATCH_START = "\u0001";
export const MATCH_END = "\u0002";

export type TextbookHit = {
  /** Slug of the book in the Textbooks tab. */
  book: string;
  bookLabel: string;
  /** PDF page number, from 1. */
  page: number;
  /** Text around the match, with matched words between MATCH_START and MATCH_END. */
  snippet: string;
};

export type TextbookSearchResult =
  | { ok: true; hits: TextbookHit[]; total: number }
  | { ok: false; error: string };

let db: Database.Database | null = null;
let openedAt = 0;

function open() {
  if (!existsSync(TEXTBOOK_INDEX_PATH)) return null;
  // Reopen after a rebuild (the script replaces the file).
  const mtime = statSync(TEXTBOOK_INDEX_PATH).mtimeMs;
  if (!db || mtime !== openedAt) {
    db?.close();
    db = new Database(TEXTBOOK_INDEX_PATH, { readonly: true, fileMustExist: true });
    openedAt = mtime;
  }
  return db;
}

/**
 * Turn what was typed into an FTS5 query: every word must appear on the page, "quoted phrases"
 * must appear as written, and the last word also matches as a prefix (so results come as you type).
 */
export function toFtsQuery(input: string): string | null {
  const parts = input.match(/"[^"]*"|[^\s"]+/g) ?? [];
  const terms = parts
    .map((p) => p.replace(/"/g, "").trim())
    .filter(Boolean)
    .map((t) => `"${t.replace(/"/g, '""')}"`);
  if (terms.length === 0) return null;
  const last = parts[parts.length - 1];
  if (!last.startsWith('"') && /\w$/.test(last) && last.length >= 3) terms[terms.length - 1] += "*";
  return terms.join(" ");
}

const LIMIT = 60;

export async function searchTextbooks(query: string, bookSlug?: string): Promise<TextbookSearchResult> {
  const fts = toFtsQuery(query);
  if (!fts) return { ok: true, hits: [], total: 0 };
  const index = open();
  if (!index) {
    return { ok: false, error: "No search index yet. Run python3 scripts/build_textbook_index.py, then search again." };
  }

  const books = await listTextbooks();
  const indexed = index.prepare("SELECT id, file_name, label FROM books").all() as {
    id: number;
    file_name: string;
    label: string;
  }[];
  const bookFor = new Map(
    indexed.flatMap((b) => {
      const book = books.find((t) => t.fileName === b.file_name);
      return book ? [[b.id, { slug: book.slug, label: b.label }] as const] : [];
    }),
  );
  const onlyBook = bookSlug ? [...bookFor].find(([, b]) => b.slug === bookSlug)?.[0] : undefined;
  const where = onlyBook ? "pages MATCH ? AND book_id = ?" : "pages MATCH ?";
  const args = onlyBook ? [fts, onlyBook] : [fts];

  try {
    const total = (index.prepare(`SELECT count(*) AS n FROM pages WHERE ${where}`).get(...args) as { n: number }).n;
    const rows = index
      .prepare(
        `SELECT book_id, page, snippet(pages, 0, ?, ?, '…', 24) AS snippet
         FROM pages WHERE ${where} ORDER BY bm25(pages) LIMIT ${LIMIT}`,
      )
      .all(MATCH_START, MATCH_END, ...args) as { book_id: number; page: number; snippet: string }[];
    const hits = rows.flatMap((r) => {
      const book = bookFor.get(r.book_id);
      return book ? [{ book: book.slug, bookLabel: book.label, page: r.page, snippet: r.snippet }] : [];
    });
    return { ok: true, hits, total };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Search failed." };
  }
}
