"use server";

import { deleteReview, getReviewStatus, logReview, setNextReview } from "@/lib/reviews/store";
import type { ReviewDepth, TopicReviewStatus } from "@/lib/reviews/types";

// The app runs locally for one person, so these actions have no auth check.

export type ReviewResult = { ok: true; status: TopicReviewStatus } | { ok: false; error: string };

function run(section: string, name: string, change?: () => void): ReviewResult {
  try {
    change?.();
    return { ok: true, status: getReviewStatus(section, name) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Something went wrong." };
  }
}

export async function getReviewStatusAction(section: string, name: string) {
  return run(section, name);
}

export async function logReviewAction(section: string, name: string, depth: ReviewDepth, reviewedOn: string, notes?: string) {
  return run(section, name, () => logReview(section, name, depth, reviewedOn, notes));
}

export async function deleteReviewAction(section: string, name: string, id: number) {
  return run(section, name, () => deleteReview(Number(id)));
}

export async function setNextReviewAction(section: string, name: string, date: string | null) {
  return run(section, name, () => setNextReview(section, name, date || null));
}
