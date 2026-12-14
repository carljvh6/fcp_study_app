"use client";

import { getDoc, onSnapshot, query, setDoc, where } from "firebase/firestore";
import { userCollection, userDoc } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import {
  IMPORTANCE,
  STATUSES,
  type ChapterProgress,
  type Importance,
  type ReaderPosition,
  type ReaderState,
  type ReadStatus,
} from "./data";

const progressId = (bookSlug: string, chapterId: string) => `${bookSlug}__${chapterId}`;

/** Your marks on a book's chapters, by chapter id, kept up to date. */
export function useChapterProgress(bookSlug: string) {
  return useLive<Map<string, ChapterProgress>>(
    (next, fail) =>
      onSnapshot(
        query(userCollection("chapterProgress"), where("bookSlug", "==", bookSlug)),
        (snap) => next(new Map(snap.docs.map((d) => [String(d.get("chapterId")), d.data() as ChapterProgress]))),
        fail,
      ),
    [bookSlug],
  );
}

/**
 * Set a chapter's importance and/or status. The write isn't awaited: offline it only completes
 * once you're back online, and the cache (and so the list) shows it straight away.
 */
export function setChapterProgress(
  bookSlug: string,
  chapterId: string,
  current: ChapterProgress | undefined,
  patch: { importance?: Importance | null; status?: ReadStatus },
) {
  const importance = patch.importance !== undefined ? patch.importance : (current?.importance ?? null);
  const status = patch.status ?? current?.status ?? "not_started";
  if (importance !== null && !IMPORTANCE.includes(importance)) return;
  if (!STATUSES.includes(status)) return;
  const value: ChapterProgress = { bookSlug, chapterId, importance, status, updatedAt: new Date().toISOString() };
  setDoc(userDoc("chapterProgress", progressId(bookSlug, chapterId)), value).catch((err) =>
    console.warn("Couldn't save the chapter:", err),
  );
}

const readerRef = () => userDoc("state", "reader");

const booksOf = (data: Record<string, unknown> | undefined): ReaderState["books"] =>
  data && typeof data.books === "object" && data.books ? (data.books as ReaderState["books"]) : {};

/** Where you were in each book, kept up to date. */
export function useReaderState() {
  return useLive<ReaderState["books"]>(
    (next, fail) => onSnapshot(readerRef(), (snap) => next(booksOf(snap.data())), fail),
    [],
  );
}

/** Where you were in a book, read once (from the offline cache if it's quicker). Null if never opened. */
export async function getReaderPosition(bookSlug: string): Promise<ReaderPosition | null> {
  try {
    const position = booksOf((await getDoc(readerRef())).data())[bookSlug];
    return position && Number.isInteger(position.page) && position.page > 0 ? position : null;
  } catch (err) {
    console.warn("Couldn't read where you were in the book:", err);
    return null;
  }
}

/** Remember the page you're on in a book (merged, so other books' positions stay). */
export function saveReaderPosition(bookSlug: string, page: number, chapterId: string | null) {
  const position: ReaderPosition = { page, chapterId, at: new Date().toISOString() };
  setDoc(readerRef(), { books: { [bookSlug]: position } }, { merge: true }).catch((err) =>
    console.warn("Couldn't save where you were in the book:", err),
  );
}
