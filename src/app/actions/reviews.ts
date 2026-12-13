"use server";

import { deleteReview, getReviewStatus, logReview, setNextReview } from "@/lib/reviews/store";
import type { ReviewDepth, TopicReviewStatus } from "@/lib/reviews/types";

// The app runs locally for one person, so these actions have no auth check.

export type ReviewResult = { ok: true; status: TopicReviewStatus } | { ok: false; error: string };

function run(topicId: number, change?: () => void): ReviewResult {
  try {
    const id = Number(topicId);
    if (!Number.isInteger(id)) throw new Error("Bad topic id.");
    change?.();
    return { ok: true, status: getReviewStatus(id) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Something went wrong." };
  }
}

export async function getReviewStatusAction(topicId: number) {
  return run(topicId);
}

export async function logReviewAction(topicId: number, depth: ReviewDepth, reviewedOn: string, notes?: string) {
  return run(topicId, () => logReview(Number(topicId), depth, reviewedOn, notes));
}

export async function deleteReviewAction(topicId: number, id: number) {
  return run(topicId, () => deleteReview(Number(topicId), Number(id)));
}

export async function setNextReviewAction(topicId: number, date: string | null) {
  return run(topicId, () => setNextReview(Number(topicId), date || null));
}
