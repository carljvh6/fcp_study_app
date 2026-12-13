import type { AllReviews } from "./client";
import type { ChapterCoverage, ReviewOverview, ReviewTopic } from "./types";

/**
 * Build the Reviews tab's overview from your reviews and the syllabus topics (in syllabus order),
 * the way the old SQL views did: topics with a review or plan, the full log, coverage per chapter.
 */
export function buildReviewOverview(topics: ReviewTopic[], { events, schedule }: AllReviews): ReviewOverview {
  const byId = new Map(topics.map((t) => [t.id, t]));
  const eventsByTopic = new Map<number, AllReviews["events"]>();
  for (const e of events) {
    if (!byId.has(e.topicId)) continue; // a topic no longer in the syllabus
    const list = eventsByTopic.get(e.topicId);
    if (list) list.push(e);
    else eventsByTopic.set(e.topicId, [e]);
  }

  const reviewed = topics.flatMap((t) => {
    const list = eventsByTopic.get(t.id) ?? []; // newest first, as events are
    const nextReviewOn = schedule.get(t.id) ?? null;
    if (list.length === 0 && !nextReviewOn) return [];
    return [
      {
        ...t,
        reviewCount: list.length,
        lastReviewedOn: list.reduce<string | null>((max, e) => (max === null || e.reviewedOn > max ? e.reviewedOn : max), null),
        lastDepth: list[0]?.depth ?? null,
        nextReviewOn,
      },
    ];
  });

  const log = events.flatMap((e) => {
    const t = byId.get(e.topicId);
    return t ? [{ ...t, eventId: e.id, depth: e.depth, reviewedOn: e.reviewedOn, notes: e.notes ?? null }] : [];
  });

  const chapters = new Map<string, ChapterCoverage>();
  for (const t of topics) {
    const c = chapters.get(t.chapter) ?? { chapter: t.chapter, topics: 0, reviewed: 0, thorough: 0, reviews: 0 };
    const list = eventsByTopic.get(t.id) ?? [];
    c.topics += 1;
    if (list.length > 0) c.reviewed += 1;
    if (list.some((e) => e.depth === "thorough")) c.thorough += 1;
    c.reviews += list.length;
    chapters.set(t.chapter, c);
  }

  return { totalTopics: topics.length, topics: reviewed, log, chapters: [...chapters.values()] };
}
