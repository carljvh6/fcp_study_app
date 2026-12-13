import "server-only";
import Database from "better-sqlite3";
import { existsSync, statSync } from "node:fs";
import path from "node:path";

/**
 * Built and updated in place by scripts/build_resources_db.py from the page maps and the podcast
 * index in docs/. The app reads the reference data (topics, textbook and podcast references) from
 * the JSON exported from it (src/lib/resources/reference.ts); this database is now only used for
 * your review history (review_events, review_schedule), which the script leaves alone.
 * TODO(firebase): review history moves to Firestore in a later step.
 */
export const RESOURCES_DB_PATH = path.join(process.cwd(), "db", "fcp_resources.sqlite");

let db: Database.Database | null = null;
let openedAt = 0;

/** The database connection, for the review store. Reopened if the file is replaced. */
export function openResourcesDb() {
  if (!existsSync(RESOURCES_DB_PATH)) {
    throw new Error("The resources database is missing. Run python3 scripts/build_resources_db.py.");
  }
  // Reopen when the file changes: the build script may have updated it. (Our own review writes
  // change it too, which just costs a cheap reopen.)
  const mtime = statSync(RESOURCES_DB_PATH).mtimeMs;
  if (!db || mtime !== openedAt) {
    db?.close();
    db = new Database(RESOURCES_DB_PATH, { fileMustExist: true });
    db.pragma("foreign_keys = ON");
    openedAt = mtime;
  }
  return db;
}
