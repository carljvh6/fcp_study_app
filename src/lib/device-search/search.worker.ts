/// <reference lib="webworker" />
/**
 * Textbook search in the browser: SQLite (WebAssembly) with FTS5, running in this worker so
 * searching never blocks the page. The index (db/textbook_search.sqlite, built by
 * scripts/build_textbook_index.py) is kept in the origin private file system through SQLite's
 * opfs-sahpool VFS, which needs no special server headers.
 */
import sqlite3InitModule, { type Database, type SAHPoolUtil, type Sqlite3Static } from "@sqlite.org/sqlite-wasm";
import { TEXTBOOKS } from "@/lib/textbooks";
import { LIMIT, MATCH_END, MATCH_START, toFtsQuery, type TextbookSearchResult, type WorkerRequest, type WorkerResponse } from "./shared";

const DB_NAME = "/textbook_search.sqlite";

let ready: Promise<{ sqlite3: Sqlite3Static; pool: SAHPoolUtil }> | null = null;
function init() {
  ready ??= (async () => {
    // sqlite3.wasm is served from public/sqlite-wasm/ (copied by scripts/copy-pdfjs-assets.mjs).
    // The package's types omit the Emscripten module options, but locateFile is honoured.
    const init = sqlite3InitModule as unknown as (options: { locateFile: (file: string) => string }) => Promise<Sqlite3Static>;
    const sqlite3 = await init({ locateFile: (file) => `/sqlite-wasm/${file}` });
    const pool = await sqlite3.installOpfsSAHPoolVfs({ name: "textbook-search", directory: ".textbook-search" });
    return { sqlite3, pool };
  })();
  return ready;
}

let db: Database | null = null;
/** book_id in the index → the book in the reader. */
let bookFor: Map<number, { slug: string; label: string }> | null = null;

async function openDb() {
  const { pool } = await init();
  if (!pool.getFileNames().includes(DB_NAME)) return null;
  if (!db) {
    db = new pool.OpfsSAHPoolDb(DB_NAME);
    const books = db.selectObjects("SELECT id, file_name, label FROM books") as { id: number; file_name: string; label: string }[];
    // The index names books by PDF file name: match them to the reader's books by name.
    bookFor = new Map(
      books.flatMap((b) => {
        const book = TEXTBOOKS.find((t) => t.match.test(b.file_name));
        return book ? [[b.id, { slug: book.slug, label: b.label }] as const] : [];
      }),
    );
  }
  return db;
}

function closeDb() {
  db?.close();
  db = null;
  bookFor = null;
}

async function status() {
  const { pool } = await init();
  const installed = pool.getFileNames().includes(DB_NAME);
  let size: number | null = null;
  if (installed) {
    const d = await openDb();
    size = d ? Number(d.selectValue("SELECT page_count * page_size FROM pragma_page_count, pragma_page_size")) : null;
  }
  return { installed, size };
}

async function search(query: string, bookSlug?: string): Promise<TextbookSearchResult> {
  const fts = toFtsQuery(query);
  if (!fts) return { ok: true, hits: [], total: 0 };
  const d = await openDb();
  if (!d || !bookFor) return { ok: false, noIndex: true, error: "Download the search index to search the books on this device." };
  const onlyBook = bookSlug ? [...bookFor].find(([, b]) => b.slug === bookSlug)?.[0] : undefined;
  const where = onlyBook !== undefined ? "pages MATCH ? AND book_id = ?" : "pages MATCH ?";
  const args = onlyBook !== undefined ? [fts, onlyBook] : [fts];
  try {
    const total = Number(d.selectValue(`SELECT count(*) FROM pages WHERE ${where}`, args));
    const rows = d.selectObjects(
      `SELECT book_id, page, snippet(pages, 0, ?, ?, '…', 24) AS snippet
       FROM pages WHERE ${where} ORDER BY bm25(pages) LIMIT ${LIMIT}`,
      [MATCH_START, MATCH_END, ...args],
    ) as { book_id: number; page: number; snippet: string }[];
    const hits = rows.flatMap((r) => {
      const book = bookFor!.get(Number(r.book_id));
      return book ? [{ book: book.slug, bookLabel: book.label, page: Number(r.page), snippet: r.snippet }] : [];
    });
    return { ok: true, hits, total };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Search failed." };
  }
}

/** Download the index (as the signed-in user) and stream it into OPFS, replacing any old copy. */
async function download(id: number, url: string, token: string) {
  const res = await fetch(url, { headers: { Authorization: `Firebase ${token}` } });
  if (!res.ok || !res.body) throw new Error(`Couldn't download the search index: HTTP ${res.status}.`);
  const total = Number(res.headers.get("Content-Length")) || null;
  const reader = res.body.getReader();
  let received = 0;
  let lastReport = 0;
  let pending = new Uint8Array(0);
  const MIN_CHUNK = 1024 * 1024; // hand SQLite reasonably big pieces (its first must hold the header)
  const next = async (): Promise<Uint8Array | undefined> => {
    while (pending.length < MIN_CHUNK) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      const joined = new Uint8Array(pending.length + value.byteLength);
      joined.set(pending);
      joined.set(value, pending.length);
      pending = joined;
      if (received - lastReport > 1024 * 1024 || received === total) {
        lastReport = received;
        post({ id, type: "progress", received, total });
      }
    }
    if (pending.length === 0) return undefined;
    const out = pending;
    pending = new Uint8Array(0);
    return out;
  };
  const { pool } = await init();
  closeDb();
  pool.unlink(DB_NAME);
  try {
    await pool.importDb(DB_NAME, next);
  } catch (err) {
    pool.unlink(DB_NAME); // don't leave half an index behind
    throw err;
  }
  post({ id, type: "progress", received, total });
  return status();
}

async function remove() {
  const { pool } = await init();
  closeDb();
  pool.unlink(DB_NAME);
  return status();
}

const post = (message: WorkerResponse) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(message);

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  try {
    let value: unknown;
    if (message.type === "status") value = await status();
    else if (message.type === "search") value = await search(message.query, message.book);
    else if (message.type === "download") value = await download(message.id, message.url, message.token);
    else value = await remove();
    post({ id: message.id, type: "result", value });
  } catch (err) {
    post({ id: message.id, type: "error", error: err instanceof Error ? err.message : String(err) });
  }
};
