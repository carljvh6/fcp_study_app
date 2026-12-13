import "server-only";
import { openResourcesDb } from "@/lib/resources/db";
import { part2Topics } from "@/lib/syllabus/part2";
import {
  isIsoDate,
  isReviewDepth,
  type ChapterCoverage,
  type ReviewDepth,
  type ReviewOverview,
  type TopicReviewStatus,
} from "./types";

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

const KIND_FOR_CATEGORY: Record<string, string> = {
  presentation: "presentations",
  must_know: "must-know",
  must_recognise: "must-recognise",
  procedure: "procedures",
  interpretation: "interpretation",
  topic: "other",
};

/** Everything for the Reviews tab: topics with a review or a plan, the full log, and coverage per chapter. */
export function getReviewOverview(): ReviewOverview {
  const db = openResourcesDb();
  const slugFor = new Map(part2Topics.map((t) => [t.sourceTitle, t.slug]));
  const topicFields = (r: { id: number; name: string; chapter: string; category: string; section: string }) => ({
    id: r.id,
    name: r.name,
    chapter: r.chapter,
    category: r.category,
    section: r.section,
    kind: KIND_FOR_CATEGORY[r.category] ?? "other",
    syllabusTopic: slugFor.get(r.section) ?? "",
  });

  const topics = (
    db
      .prepare(
        `SELECT s.topic_id AS id, t.name, t.chapter, t.category, t.syllabus_section AS section,
                s.review_count, s.last_reviewed_on, s.last_depth, s.next_review_on
         FROM topic_review_status s JOIN topics t ON t.id = s.topic_id
         WHERE s.review_count > 0 OR s.next_review_on IS NOT NULL
         ORDER BY t.sort_order`,
      )
      .all() as {
      id: number;
      name: string;
      chapter: string;
      category: string;
      section: string;
      review_count: number;
      last_reviewed_on: string | null;
      last_depth: ReviewDepth | null;
      next_review_on: string | null;
    }[]
  ).map((r) => ({
    ...topicFields(r),
    reviewCount: r.review_count,
    lastReviewedOn: r.last_reviewed_on,
    lastDepth: r.last_depth,
    nextReviewOn: r.next_review_on,
  }));

  const log = (
    db
      .prepare(
        `SELECT e.id AS event_id, e.depth, e.reviewed_on, e.notes,
                t.id, t.name, t.chapter, t.category, t.syllabus_section AS section
         FROM review_events e JOIN topics t ON t.id = e.topic_id
         ORDER BY e.reviewed_on DESC, e.id DESC`,
      )
      .all() as {
      event_id: number;
      depth: ReviewDepth;
      reviewed_on: string;
      notes: string | null;
      id: number;
      name: string;
      chapter: string;
      category: string;
      section: string;
    }[]
  ).map((r) => ({ ...topicFields(r), eventId: r.event_id, depth: r.depth, reviewedOn: r.reviewed_on, notes: r.notes }));

  const chapters = db
    .prepare(
      `SELECT t.chapter,
              count(*) AS topics,
              sum(EXISTS (SELECT 1 FROM review_events e WHERE e.topic_id = t.id)) AS reviewed,
              sum(EXISTS (SELECT 1 FROM review_events e WHERE e.topic_id = t.id AND e.depth = 'thorough')) AS thorough,
              (SELECT count(*) FROM review_events e JOIN topics t2 ON t2.id = e.topic_id WHERE t2.chapter = t.chapter) AS reviews
       FROM topics t GROUP BY t.chapter ORDER BY min(t.sort_order)`,
    )
    .all() as ChapterCoverage[];

  const totalTopics = (db.prepare("SELECT count(*) AS n FROM topics").get() as { n: number }).n;
  return { totalTopics, topics, log, chapters };
}
