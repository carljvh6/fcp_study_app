"use client";

import { addDoc, deleteDoc, onSnapshot, query, setDoc, where, type QuerySnapshot } from "firebase/firestore";
import { userCollection, userDoc } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import {
  isIsoDate,
  isReviewDepth,
  type ReviewDepth,
  type ReviewEvent,
  type StoredReviewEvent,
  type TopicReviewStatus,
} from "./types";

/**
 * Your review history in Firestore:
 *   users/{uid}/reviewEvents/{id}        one doc per review: topicId, depth, reviewedOn, notes, createdAt
 *   users/{uid}/reviewSchedule/{topicId} the planned next review: nextReviewOn, updatedAt
 * topicId is the stable topic id from src/data/reference/topics.json.
 */

export type StoredReview = StoredReviewEvent & { id: string };

const toReviews = (snap: QuerySnapshot) =>
  snap.docs.map((d) => ({ id: d.id, ...(d.data() as StoredReviewEvent) }));

/** Newest first: by date, then by when it was logged. */
export function byNewest(a: StoredReview, b: StoredReview) {
  return b.reviewedOn.localeCompare(a.reviewedOn) || (b.createdAt ?? "").localeCompare(a.createdAt ?? "") || b.id.localeCompare(a.id);
}

/** One topic's reviews and planned next review, kept up to date. */
export function useTopicReviewStatus(topicId: number) {
  return useLive<TopicReviewStatus>(
    (next, fail) => {
      let events: ReviewEvent[] | null = null;
      let nextReviewOn: string | null | undefined;
      const emit = () => {
        if (events && nextReviewOn !== undefined) next({ events, nextReviewOn });
      };
      const stopEvents = onSnapshot(
        query(userCollection("reviewEvents"), where("topicId", "==", topicId)),
        (snap) => {
          events = toReviews(snap)
            .sort(byNewest)
            .map(({ id, depth, reviewedOn, notes }) => ({ id, depth, reviewedOn, notes: notes ?? null }));
          emit();
        },
        fail,
      );
      const stopSchedule = onSnapshot(
        userDoc("reviewSchedule", String(topicId)),
        (snap) => {
          nextReviewOn = (snap.data()?.nextReviewOn as string | undefined) ?? null;
          emit();
        },
        fail,
      );
      return () => {
        stopEvents();
        stopSchedule();
      };
    },
    [topicId],
  );
}

export type AllReviews = { events: StoredReview[]; schedule: Map<number, string> };

/** Every review and every planned review, for the Reviews tab. */
export function useAllReviews() {
  return useLive<AllReviews>((next, fail) => {
    let events: StoredReview[] | null = null;
    let schedule: Map<number, string> | null = null;
    const emit = () => {
      if (events && schedule) next({ events, schedule });
    };
    const stopEvents = onSnapshot(
      userCollection("reviewEvents"),
      (snap) => {
        events = toReviews(snap).sort(byNewest);
        emit();
      },
      fail,
    );
    const stopSchedule = onSnapshot(
      userCollection("reviewSchedule"),
      (snap) => {
        schedule = new Map(snap.docs.map((d) => [Number(d.id), d.data().nextReviewOn as string]));
        emit();
      },
      fail,
    );
    return () => {
      stopEvents();
      stopSchedule();
    };
  }, []);
}

export type ReviewResult = { ok: true } | { ok: false; error: string };

async function run(fn: () => Promise<unknown>): Promise<ReviewResult> {
  try {
    await fn();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Something went wrong." };
  }
}

/*
 * Writes resolve once the server has them, which never happens offline; the offline cache shows the
 * change straight away regardless. So don't wait for them: report only errors that happen at once.
 */
function send(write: Promise<unknown>) {
  write.catch((err) => console.warn("Couldn't save to Firestore:", err));
}

export function logReview(topicId: number, depth: ReviewDepth, reviewedOn: string, notes?: string) {
  return run(async () => {
    if (!Number.isInteger(topicId)) throw new Error("Bad topic id.");
    if (!isReviewDepth(depth)) throw new Error("Depth must be brief, medium or thorough.");
    if (!isIsoDate(reviewedOn)) throw new Error("Review date must be YYYY-MM-DD.");
    const review: StoredReviewEvent = {
      topicId,
      depth,
      reviewedOn,
      notes: notes?.trim() || null,
      createdAt: new Date().toISOString(),
    };
    send(addDoc(userCollection("reviewEvents"), review));
  });
}

export function deleteReview(eventId: string) {
  return run(async () => send(deleteDoc(userDoc("reviewEvents", eventId))));
}

/** Plan the next review for a date, or clear it with null. */
export function setNextReview(topicId: number, date: string | null) {
  return run(async () => {
    const ref = userDoc("reviewSchedule", String(topicId));
    if (!date) return send(deleteDoc(ref));
    if (!isIsoDate(date)) throw new Error("Next review date must be YYYY-MM-DD.");
    send(setDoc(ref, { nextReviewOn: date, updatedAt: new Date().toISOString() }));
  });
}
