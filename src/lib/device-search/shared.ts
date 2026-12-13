/**
 * Shared by the search worker and the page: result types, the snippet markers, and how typed text
 * becomes an FTS5 query.
 */

/** Snippet markers around matched words, split apart again in the UI. */
export const MATCH_START = "\u0001";
export const MATCH_END = "\u0002";

/** At most this many results per search. */
export const LIMIT = 60;

export type TextbookHit = {
  /** Slug of the book in the Textbooks tab (src/lib/textbooks.ts). */
  book: string;
  bookLabel: string;
  /** PDF page number, from 1. */
  page: number;
  /** Text around the match, with matched words between MATCH_START and MATCH_END. */
  snippet: string;
};

export type TextbookSearchResult =
  | { ok: true; hits: TextbookHit[]; total: number }
  | { ok: false; error: string; noIndex?: boolean };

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

/** The index on this device: whether it's there, its size, and which version of the bucket file it is. */
export type IndexStatus = { installed: boolean; size: number | null };

/** Messages to the worker. Each has an id; the worker answers with the same id. */
export type WorkerRequest =
  | { id: number; type: "status" }
  | { id: number; type: "search"; query: string; book?: string }
  | { id: number; type: "download"; url: string; token: string }
  | { id: number; type: "remove" };

export type WorkerResponse =
  | { id: number; type: "result"; value: unknown }
  | { id: number; type: "error"; error: string }
  | { id: number; type: "progress"; received: number; total: number | null };
