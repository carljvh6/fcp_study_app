import chaptersJson from "@/data/chapters.json";

/**
 * The chapters of each textbook: titles and page numbers from the PDFs' bookmarks, built by
 * scripts/build_chapter_lists.mjs into src/data/chapters.json. No book text.
 */
export type Chapter = {
  /** The chapter number as a string; unique within a book. */
  id: string;
  number: number;
  title: string;
  /** Harrison: "Part 2: …". Kumar & Clark: "Section 3: …". */
  part: string | null;
  /** Harrison only: "Section 1: Pain" within a part. */
  section: string | null;
  /** The PDF's own page numbers (what the reader opens). */
  pdfPageStart: number;
  pdfPageEnd: number;
  /** The printed page number, if known. */
  bookPageStart: number | null;
};

const CHAPTERS = chaptersJson as Record<string, Chapter[]>;

export function chaptersOf(bookSlug: string): readonly Chapter[] {
  return CHAPTERS[bookSlug] ?? [];
}

/** The chapter a PDF page is in, if any (front matter and the index have none). */
export function chapterAt(bookSlug: string, pdfPage: number): Chapter | null {
  const list = chaptersOf(bookSlug);
  let lo = 0;
  let hi = list.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = list[mid];
    if (pdfPage < c.pdfPageStart) hi = mid - 1;
    else if (pdfPage > c.pdfPageEnd) lo = mid + 1;
    else return c;
  }
  return null;
}

export function chapterById(bookSlug: string, id: string | null | undefined): Chapter | null {
  return (id && chaptersOf(bookSlug).find((c) => c.id === id)) || null;
}

export const IMPORTANCE = ["high", "medium", "low", "none"] as const;
export type Importance = (typeof IMPORTANCE)[number];
export const IMPORTANCE_LABEL: Record<Importance, string> = { high: "High", medium: "Medium", low: "Low", none: "None" };

export const STATUSES = ["not_started", "in_progress", "finished"] as const;
export type ReadStatus = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<ReadStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  finished: "Finished",
};

/** Your marks on one chapter: users/{uid}/chapterProgress/{bookSlug}__{chapterId}. */
export type ChapterProgress = {
  bookSlug: string;
  chapterId: string;
  /** null until you set it. */
  importance: Importance | null;
  status: ReadStatus;
  updatedAt: string;
};

/** Where you were in each book: users/{uid}/state/reader. */
export type ReaderPosition = { page: number; chapterId: string | null; at: string };
export type ReaderState = { books: Record<string, ReaderPosition> };
