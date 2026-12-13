import "server-only";
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";

/**
 * Your own study data lives in data/ (git-ignored), one SQLite file per feature:
 * data/history.sqlite, data/playlist.sqlite and data/uploads.sqlite. Unlike
 * db/fcp_resources.sqlite they're created by the app itself, the first time they're used.
 */
export const DATA_DIR = path.join(process.cwd(), "data");

// One connection per file, kept across requests (and across dev-server reloads of this module).
const globalDbs = globalThis as unknown as { __userDbs?: Map<string, Database.Database> };
const dbs = (globalDbs.__userDbs ??= new Map());

/** Open data/<file>, creating it and its tables (schema uses CREATE ... IF NOT EXISTS) if needed. */
export function openUserDb(file: string, schema: string) {
  let db = dbs.get(file);
  if (!db) {
    mkdirSync(DATA_DIR, { recursive: true });
    db = new Database(path.join(DATA_DIR, file));
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    db.exec(schema);
    dbs.set(file, db);
  }
  return db;
}
