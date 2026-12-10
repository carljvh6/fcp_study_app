import "server-only";
import { existsSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

/** Built by scripts/build_resources_db.py from the docs/ page maps and podcast list. */
export const RESOURCES_DB_PATH = path.join(process.cwd(), "db", "fcp_resources.sqlite");

let db: Database.Database | null = null;

export function resourcesDb(): Database.Database | null {
  if (db) return db;
  if (!existsSync(RESOURCES_DB_PATH)) return null;
  db = new Database(RESOURCES_DB_PATH, { readonly: true, fileMustExist: true });
  return db;
}
