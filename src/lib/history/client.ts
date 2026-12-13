"use client";

import {
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { getDb, userCollection, userDoc } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import type { HistoryEvent, HistoryInput } from "./types";

/**
 * Your history in Firestore: users/{uid}/history/{id}, one document per topic opened, textbook
 * page opened or podcast listened to, with the details copied in (so it still reads right if the
 * syllabus changes). occurredAt is an ISO time and orders the list.
 */

/** Opening the same thing again within this many seconds (a reload, say) isn't a new entry. */
const REPEAT_WINDOW_MS = 60_000;
/** The History tab shows at most this many entries. */
export const HISTORY_LIMIT = 2000;

const EMPTY: Omit<HistoryEvent, "id" | "kind" | "occurredAt"> = {
  source: null,
  topicId: null,
  topicName: null,
  chapter: null,
  category: null,
  syllabusSection: null,
  bookSlug: null,
  bookTitle: null,
  pdfPage: null,
  bookChapter: null,
  episodeId: null,
  show: null,
  showName: null,
  episodeTitle: null,
  episodeLink: null,
  episodeDate: null,
  startSeconds: null,
  endSeconds: null,
};

function toStored(input: HistoryInput): Omit<HistoryEvent, "id"> {
  const base = { ...EMPTY, kind: input.kind, occurredAt: new Date().toISOString(), source: input.source?.slice(0, 40) ?? null };
  switch (input.kind) {
    case "topic":
      return {
        ...base,
        topicId: input.topicId,
        topicName: input.topicName,
        chapter: input.chapter,
        category: input.category,
        syllabusSection: input.syllabusSection,
      };
    case "textbook": {
      const page = input.pdfPage != null && Number.isInteger(input.pdfPage) && input.pdfPage > 0 ? input.pdfPage : null;
      return { ...base, bookSlug: input.bookSlug, bookTitle: input.bookTitle, pdfPage: page, bookChapter: page ? input.bookChapter : null };
    }
    case "podcast": {
      const start = Number.isFinite(input.positionSeconds) ? input.positionSeconds! : 0;
      return {
        ...base,
        episodeId: input.episodeId.slice(0, 500),
        show: input.show.slice(0, 100),
        showName: input.showName.slice(0, 200),
        episodeTitle: input.title.slice(0, 500),
        episodeLink: input.link.slice(0, 1000),
        episodeDate: input.date.slice(0, 20),
        startSeconds: start,
        endSeconds: start,
      };
    }
  }
}

/** The same thing, for spotting repeats. */
function sameThing(a: Omit<HistoryEvent, "id">, b: Omit<HistoryEvent, "id">) {
  if (a.kind !== b.kind) return false;
  if (a.kind === "topic") return a.topicId === b.topicId;
  if (a.kind === "textbook") return a.bookSlug === b.bookSlug && a.pdfPage === b.pdfPage;
  return a.episodeId === b.episodeId;
}

/**
 * Log something to your history. Never gets in your way: a failure is only reported in the
 * console. Resolves to the entry's id (also for a repeat folded into a recent entry), or null.
 */
export async function logHistoryEvent(input: HistoryInput): Promise<string | null> {
  try {
    const entry = toStored(input);
    // A repeat of something in the last minute is the same entry. (Reads the newest few from the cache.)
    const recent = await getDocs(query(userCollection("history"), orderBy("occurredAt", "desc"), limit(20)));
    const cutoff = new Date(Date.now() - REPEAT_WINDOW_MS).toISOString();
    const repeat = recent.docs.find((d) => {
      const e = d.data() as Omit<HistoryEvent, "id">;
      return e.occurredAt >= cutoff && sameThing(e, entry);
    });
    if (repeat) return repeat.id;
    const ref = doc(userCollection("history"));
    setDoc(ref, entry).catch((err) => console.warn("Couldn't save to history:", err));
    return ref.id;
  } catch (err) {
    console.warn("Couldn't save to history:", err);
    return null;
  }
}

const furthest = new Map<string, number>();

/** Move a podcast listen's end point forward as you keep listening. */
export function updateListenPosition(id: string, positionSeconds: number) {
  if (!Number.isFinite(positionSeconds) || positionSeconds < 0) return;
  if (positionSeconds <= (furthest.get(id) ?? 0)) return;
  furthest.set(id, positionSeconds);
  updateDoc(userDoc("history", id), { endSeconds: positionSeconds }).catch((err) =>
    console.warn("Couldn't save your listen:", err),
  );
}

/** Your latest history entries, newest first, kept up to date. */
export function useHistory() {
  return useLive<HistoryEvent[]>(
    (next, fail) =>
      onSnapshot(
        query(userCollection("history"), orderBy("occurredAt", "desc"), limit(HISTORY_LIMIT)),
        (snap) => next(snap.docs.map((d) => ({ ...EMPTY, ...(d.data() as Omit<HistoryEvent, "id">), id: d.id }))),
        fail,
      ),
    [],
  );
}

// Deletes aren't awaited: offline they only complete once you're back online, and the cache
// (and so the list) drops the entries straight away.
const report = (err: unknown) => console.warn("Couldn't delete from your history:", err);

export function deleteHistoryEvent(id: string) {
  deleteDoc(userDoc("history", id)).catch(report);
}

/** Delete your whole history, in batches of 500 (Firestore's limit per batch). */
export async function clearHistory() {
  const all = await getDocs(userCollection("history"));
  for (let i = 0; i < all.docs.length; i += 500) {
    const batch = writeBatch(getDb());
    for (const d of all.docs.slice(i, i + 500)) batch.delete(d.ref);
    batch.commit().catch(report);
  }
}
