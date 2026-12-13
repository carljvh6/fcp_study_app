import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { openResourcesDb } from "@/lib/resources/db";
import { DATA_DIR, openUserDb } from "@/lib/userdb";
import type { UploadTopic, UploadedResource } from "./types";

/**
 * Resources you add yourself: a file or photo, the topics it's about, and whether it contains PII.
 *
 * TODO(storage): decide where uploads should really live. For now the files are in
 * data/uploads/ and their details in data/uploads.sqlite, on this computer only (git-ignored,
 * not backed up). Anything marked contains_pii needs particular care when this moves: access
 * control, encryption, where it's hosted (POPIA). Hosting is moving to Firebase (Cloud Storage), see the README.
 */
export const UPLOADS_DIR = path.join(DATA_DIR, "uploads");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS uploaded_resources (
  id INTEGER PRIMARY KEY,
  stored_name TEXT NOT NULL UNIQUE,    -- file name in data/uploads/
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  title TEXT NOT NULL,
  notes TEXT,
  contains_pii INTEGER NOT NULL CHECK (contains_pii IN (0, 1)),
  source TEXT NOT NULL CHECK (source IN ('file', 'camera')),
  uploaded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
-- The topics a resource is about. topic_id is topics.id in db/fcp_resources.sqlite; the name and
-- chapter are copied in so the link still reads right if the syllabus changes.
CREATE TABLE IF NOT EXISTS uploaded_resource_topics (
  resource_id INTEGER NOT NULL REFERENCES uploaded_resources(id) ON DELETE CASCADE,
  topic_id INTEGER NOT NULL,
  topic_name TEXT NOT NULL,
  chapter TEXT NOT NULL,
  category TEXT NOT NULL,
  PRIMARY KEY (resource_id, topic_id)
);
CREATE INDEX IF NOT EXISTS uploaded_resource_topics_topic ON uploaded_resource_topics(topic_id);
`;

const db = () => openUserDb("uploads.sqlite", SCHEMA);

/** Every syllabus topic, for the topic picker. */
export function listAllTopics(): UploadTopic[] {
  return openResourcesDb()
    .prepare("SELECT id, name, chapter, category FROM topics ORDER BY sort_order")
    .all() as UploadTopic[];
}

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/heic": ".heic",
  "image/gif": ".gif",
  "application/pdf": ".pdf",
};

export async function saveUpload(input: {
  file: File;
  title: string;
  notes: string | null;
  containsPii: boolean;
  source: "file" | "camera";
  topicIds: number[];
}): Promise<number> {
  const topicRows = input.topicIds.length
    ? (openResourcesDb()
        .prepare(
          `SELECT id, name, chapter, category FROM topics WHERE id IN (${input.topicIds.map(() => "?").join(",")})`,
        )
        .all(...input.topicIds) as UploadTopic[])
    : [];
  if (topicRows.length === 0) throw new Error("Pick at least one topic.");

  const bytes = Buffer.from(await input.file.arrayBuffer());
  const ext = path.extname(input.file.name).toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 10) || EXTENSIONS[input.file.type] || "";
  const storedName = `${randomUUID()}${ext}`;
  mkdirSync(UPLOADS_DIR, { recursive: true });
  await writeFile(path.join(UPLOADS_DIR, storedName), bytes, { flag: "wx" });

  try {
    const d = db();
    return d.transaction(() => {
      const id = Number(
        d
          .prepare(
            `INSERT INTO uploaded_resources (stored_name, original_name, mime_type, size_bytes, sha256, title, notes,
                                             contains_pii, source)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            storedName,
            input.file.name.slice(0, 300) || storedName,
            input.file.type || "application/octet-stream",
            bytes.length,
            createHash("sha256").update(bytes).digest("hex"),
            input.title.slice(0, 300),
            input.notes?.slice(0, 5000) || null,
            input.containsPii ? 1 : 0,
            input.source,
          ).lastInsertRowid,
      );
      const link = d.prepare(
        `INSERT INTO uploaded_resource_topics (resource_id, topic_id, topic_name, chapter, category) VALUES (?, ?, ?, ?, ?)`,
      );
      for (const t of topicRows) link.run(id, t.id, t.name, t.chapter, t.category);
      return id;
    })();
  } catch (err) {
    await unlink(path.join(UPLOADS_DIR, storedName)).catch(() => {});
    throw err;
  }
}

type ResourceRow = {
  id: number;
  stored_name: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  title: string;
  notes: string | null;
  contains_pii: number;
  source: "file" | "camera";
  uploaded_at: string;
};

export function listUploads(): UploadedResource[] {
  const d = db();
  const rows = d.prepare("SELECT * FROM uploaded_resources ORDER BY uploaded_at DESC, id DESC").all() as ResourceRow[];
  const links = d
    .prepare("SELECT resource_id, topic_id, topic_name, chapter, category FROM uploaded_resource_topics")
    .all() as { resource_id: number; topic_id: number; topic_name: string; chapter: string; category: string }[];
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    notes: r.notes,
    originalName: r.original_name,
    mimeType: r.mime_type,
    sizeBytes: r.size_bytes,
    containsPii: r.contains_pii === 1,
    source: r.source,
    uploadedAt: r.uploaded_at,
    topics: links
      .filter((l) => l.resource_id === r.id)
      .map((l) => ({ id: l.topic_id, name: l.topic_name, chapter: l.chapter, category: l.category })),
  }));
}

export async function readUpload(id: number) {
  const row = db().prepare("SELECT * FROM uploaded_resources WHERE id = ?").get(id) as ResourceRow | undefined;
  if (!row) return null;
  return { row, bytes: await readFile(path.join(UPLOADS_DIR, row.stored_name)) };
}

export async function deleteUpload(id: number) {
  const row = db().prepare("SELECT stored_name FROM uploaded_resources WHERE id = ?").get(id) as
    | { stored_name: string }
    | undefined;
  if (!row) return;
  db().prepare("DELETE FROM uploaded_resources WHERE id = ?").run(id);
  await unlink(path.join(UPLOADS_DIR, row.stored_name)).catch(() => {});
}
