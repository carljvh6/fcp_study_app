import "server-only";
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";

/**
 * Local SQLite files in data/ (git-ignored), created by the app the first time they're used. Only
 * uploads (data/uploads.sqlite) still use this; reviews, the review list, history and the player
 * moved to Firestore. TODO(firebase): uploads move to Cloud Storage + Firestore in a later step.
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
