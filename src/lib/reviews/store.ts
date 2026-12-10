import "server-only";
import { openResourcesDb } from "@/lib/resources/db";
import { isIsoDate, isReviewDepth, type ReviewDepth, type TopicReviewStatus } from "./types";

/**
 * Your review history lives in db/fcp_resources.sqlite, next to the topics it's about:
 * review_events (one row per review) and review_schedule (the planned next review per topic),
 * both linked to topics.id. scripts/build_resources_db.py creates these tables and never clears
 * them, and keeps topic ids stable when it updates the topics.
 */

function topicExists(topicId: number) {
  const row = openResourcesDb().prepare("SELECT 1 FROM topics WHERE id = ?").get(topicId);
  if (!row) throw new Error(`There is no topic with id ${topicId}.`);
}

export function getReviewStatus(topicId: number): TopicReviewStatus {
  const db = openResourcesDb();
  const events = db
    .prepare(
      `SELECT id, depth, reviewed_on AS reviewedOn, notes FROM review_events
       WHERE topic_id = ? ORDER BY reviewed_on DESC, id DESC`,
    )
    .all(topicId) as TopicReviewStatus["events"];
  const next = db.prepare("SELECT next_review_on AS v FROM review_schedule WHERE topic_id = ?").get(topicId) as
    | { v: string }
    | undefined;
  return { events, nextReviewOn: next?.v ?? null };
}

export function logReview(topicId: number, depth: ReviewDepth, reviewedOn: string, notes?: string) {
  if (!isReviewDepth(depth)) throw new Error("Depth must be brief, medium or thorough.");
  if (!isIsoDate(reviewedOn)) throw new Error("Review date must be YYYY-MM-DD.");
  topicExists(topicId);
  openResourcesDb()
    .prepare("INSERT INTO review_events (topic_id, depth, reviewed_on, notes) VALUES (?, ?, ?, ?)")
    .run(topicId, depth, reviewedOn, notes?.trim() || null);
}

export function deleteReview(topicId: number, id: number) {
  openResourcesDb().prepare("DELETE FROM review_events WHERE id = ? AND topic_id = ?").run(id, topicId);
}

/** Plan the next review for a date, or clear it with null. */
export function setNextReview(topicId: number, date: string | null) {
  const db = openResourcesDb();
  if (date === null) {
    db.prepare("DELETE FROM review_schedule WHERE topic_id = ?").run(topicId);
    return;
  }
  if (!isIsoDate(date)) throw new Error("Next review date must be YYYY-MM-DD.");
  topicExists(topicId);
  db.prepare(
    `INSERT INTO review_schedule (topic_id, next_review_on) VALUES (?, ?)
     ON CONFLICT (topic_id) DO UPDATE SET next_review_on = excluded.next_review_on, updated_at = datetime('now')`,
  ).run(topicId, date);
}
