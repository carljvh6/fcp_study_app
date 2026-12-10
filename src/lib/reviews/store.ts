import "server-only";
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { findResourceTopic, RESOURCES_DB_PATH } from "@/lib/resources/db";
import { isIsoDate, isReviewDepth, type ReviewDepth, type TopicReviewStatus } from "./types";

/**
 * Your review history lives in data/reviews.sqlite (git-ignored, like the review list), not in
 * db/fcp_resources.sqlite: that file is rebuilt from docs/ and committed, which would wipe or
 * publish it. Each row links to the resources database's topics table by topic_id, and also
 * keeps the topic's syllabus section and name, which stay the same when that database is rebuilt
 * and its ids shift. The app reads by section and name.
 *
 * To query both together:
 *   sqlite3 data/reviews.sqlite "ATTACH 'db/fcp_resources.sqlite' AS res; SELECT ..."
 */
export const REVIEWS_DB_PATH = path.join(process.cwd(), "data", "reviews.sqlite");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS review_events (
  id INTEGER PRIMARY KEY,
  topic_id INTEGER NOT NULL,          -- topics.id in db/fcp_resources.sqlite
  topic_section TEXT NOT NULL,        -- topics.syllabus_section
  topic_name TEXT NOT NULL,           -- topics.name
  depth TEXT NOT NULL CHECK (depth IN ('brief', 'medium', 'thorough')),
  reviewed_on TEXT NOT NULL,          -- YYYY-MM-DD
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS review_events_topic ON review_events(topic_section, topic_name);

-- The date you plan to review a topic next: one row per topic that has one.
CREATE TABLE IF NOT EXISTS review_schedule (
  topic_section TEXT NOT NULL,
  topic_name TEXT NOT NULL,
  topic_id INTEGER NOT NULL,
  next_review_on TEXT NOT NULL,       -- YYYY-MM-DD
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (topic_section, topic_name)
);

-- Per topic: how many reviews, the last one and its depth, and the planned next one.
CREATE VIEW IF NOT EXISTS topic_review_status AS
WITH keys AS (
  SELECT topic_section, topic_name, topic_id FROM review_events
  UNION SELECT topic_section, topic_name, topic_id FROM review_schedule
)
SELECT k.topic_id, k.topic_section, k.topic_name,
  (SELECT count(*) FROM review_events e
     WHERE e.topic_section = k.topic_section AND e.topic_name = k.topic_name) AS review_count,
  (SELECT max(reviewed_on) FROM review_events e
     WHERE e.topic_section = k.topic_section AND e.topic_name = k.topic_name) AS last_reviewed_on,
  (SELECT depth FROM review_events e
     WHERE e.topic_section = k.topic_section AND e.topic_name = k.topic_name
     ORDER BY reviewed_on DESC, id DESC LIMIT 1) AS last_depth,
  (SELECT next_review_on FROM review_schedule s
     WHERE s.topic_section = k.topic_section AND s.topic_name = k.topic_name) AS next_review_on
FROM keys k
GROUP BY k.topic_section, k.topic_name;
`;

let db: Database.Database | null = null;

function open() {
  if (!db) {
    mkdirSync(path.dirname(REVIEWS_DB_PATH), { recursive: true });
    db = new Database(REVIEWS_DB_PATH);
    db.pragma("journal_mode = WAL");
    db.exec(SCHEMA);
  }
  return db;
}

/** The resources database's row for this entry; reviews can only be kept for topics it has. */
function topicFor(section: string, name: string) {
  const topic = findResourceTopic(section, name);
  if (!topic) throw new Error(`“${name}” isn't in the topics table of ${path.basename(RESOURCES_DB_PATH)}.`);
  return topic;
}

export function getReviewStatus(section: string, name: string): TopicReviewStatus {
  const topic = topicFor(section, name);
  const d = open();
  const events = d
    .prepare(
      `SELECT id, depth, reviewed_on AS reviewedOn, notes FROM review_events
       WHERE topic_section = ? AND topic_name = ? ORDER BY reviewed_on DESC, id DESC`,
    )
    .all(topic.section, topic.name) as TopicReviewStatus["events"];
  const next = d
    .prepare("SELECT next_review_on AS v FROM review_schedule WHERE topic_section = ? AND topic_name = ?")
    .get(topic.section, topic.name) as { v: string } | undefined;
  return { events, nextReviewOn: next?.v ?? null };
}

export function logReview(section: string, name: string, depth: ReviewDepth, reviewedOn: string, notes?: string) {
  if (!isReviewDepth(depth)) throw new Error("Depth must be brief, medium or thorough.");
  if (!isIsoDate(reviewedOn)) throw new Error("Review date must be YYYY-MM-DD.");
  const topic = topicFor(section, name);
  open()
    .prepare(
      `INSERT INTO review_events (topic_id, topic_section, topic_name, depth, reviewed_on, notes)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(topic.id, topic.section, topic.name, depth, reviewedOn, notes?.trim() || null);
}

export function deleteReview(id: number) {
  open().prepare("DELETE FROM review_events WHERE id = ?").run(id);
}

/** Plan the next review for a date, or clear it with null. */
export function setNextReview(section: string, name: string, date: string | null) {
  const topic = topicFor(section, name);
  const d = open();
  if (date === null) {
    d.prepare("DELETE FROM review_schedule WHERE topic_section = ? AND topic_name = ?").run(topic.section, topic.name);
    return;
  }
  if (!isIsoDate(date)) throw new Error("Next review date must be YYYY-MM-DD.");
  d.prepare(
    `INSERT INTO review_schedule (topic_section, topic_name, topic_id, next_review_on) VALUES (?, ?, ?, ?)
     ON CONFLICT (topic_section, topic_name)
     DO UPDATE SET next_review_on = excluded.next_review_on, topic_id = excluded.topic_id, updated_at = datetime('now')`,
  ).run(topic.section, topic.name, topic.id, date);
}
