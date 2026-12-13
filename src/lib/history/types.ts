export const HISTORY_KINDS = ["topic", "textbook", "podcast"] as const;
export type HistoryKind = (typeof HISTORY_KINDS)[number];

/** What the browser sends when something happens. */
export type HistoryInput =
  | {
      kind: "topic";
      topicId: number;
      topicName: string;
      chapter: string;
      category: string;
      /** Syllabus section heading, as in the reference topics. */
      syllabusSection: string;
      /** Where it was opened from, e.g. "topics", "sidebar", "reviews". */
      source?: string;
    }
  | {
      kind: "textbook";
      bookSlug: string;
      bookTitle: string;
      pdfPage: number | null;
      /** The book chapter containing that page, from the page maps. */
      bookChapter: string | null;
      source?: string;
    }
  | {
      kind: "podcast";
      episodeId: string;
      show: string;
      showName: string;
      title: string;
      link: string;
      date: string;
      /** Where you were in the episode when it started playing. */
      positionSeconds?: number;
      source?: string;
    };

/**
 * One entry of the history, as the History tab shows it. Stored in Firestore as
 * users/{uid}/history/{id} with every field but id.
 */
export type HistoryEvent = {
  /** Firestore document id. */
  id: string;
  kind: HistoryKind;
  /** ISO timestamp, UTC. */
  occurredAt: string;
  source: string | null;
  // topic
  topicId: number | null;
  topicName: string | null;
  chapter: string | null;
  category: string | null;
  syllabusSection: string | null;
  // textbook
  bookSlug: string | null;
  bookTitle: string | null;
  pdfPage: number | null;
  /** Chapter of the book that page falls in, when the page maps know it. */
  bookChapter: string | null;
  // podcast
  episodeId: string | null;
  show: string | null;
  showName: string | null;
  episodeTitle: string | null;
  episodeLink: string | null;
  episodeDate: string | null;
  startSeconds: number | null;
  /** Furthest point reached in this listen, updated as you listen. */
  endSeconds: number | null;
};

export function isHistoryKind(value: unknown): value is HistoryKind {
  return typeof value === "string" && (HISTORY_KINDS as readonly string[]).includes(value);
}
