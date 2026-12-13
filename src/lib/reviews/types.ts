export const REVIEW_DEPTHS = ["brief", "medium", "thorough"] as const;
export type ReviewDepth = (typeof REVIEW_DEPTHS)[number];

/** One time you reviewed a topic. */
export type ReviewEvent = {
  /** Firestore document id in users/{uid}/reviewEvents. */
  id: string;
  depth: ReviewDepth;
  /** YYYY-MM-DD */
  reviewedOn: string;
  notes: string | null;
};

export type TopicReviewStatus = {
  /** Newest first. */
  events: ReviewEvent[];
  /** YYYY-MM-DD, or null when no future review is planned. */
  nextReviewOn: string | null;
};

export const isReviewDepth = (d: unknown): d is ReviewDepth =>
  typeof d === "string" && (REVIEW_DEPTHS as readonly string[]).includes(d);

export const isIsoDate = (d: unknown): d is string =>
  typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

/** A topic as the Reviews tab shows it, with what's needed to open its resources box. */
export type ReviewTopic = {
  id: number;
  name: string;
  chapter: string;
  category: string;
  /** Syllabus section heading, for looking the topic up. */
  section: string;
  /** Group kind in the syllabus view (must-know, procedures, ...). */
  kind: string;
  /** Slug of the syllabus topic (system), for the review list. */
  syllabusTopic: string;
};

export type ReviewTopicStatus = ReviewTopic & {
  reviewCount: number;
  lastReviewedOn: string | null;
  lastDepth: ReviewDepth | null;
  nextReviewOn: string | null;
};

export type ReviewLogEntry = ReviewTopic & {
  eventId: string;
  depth: ReviewDepth;
  reviewedOn: string;
  notes: string | null;
};

export type ChapterCoverage = {
  chapter: string;
  topics: number;
  reviewed: number;
  thorough: number;
  reviews: number;
};

export type ReviewOverview = {
  totalTopics: number;
  /** Every topic you've reviewed or planned a review for. */
  topics: ReviewTopicStatus[];
  /** Every review, newest first. */
  log: ReviewLogEntry[];
  chapters: ChapterCoverage[];
};

/** A review as stored in users/{uid}/reviewEvents/{id}. */
export type StoredReviewEvent = {
  topicId: number;
  depth: ReviewDepth;
  /** YYYY-MM-DD */
  reviewedOn: string;
  notes: string | null;
  /** ISO time it was logged; orders reviews on the same day. */
  createdAt: string;
};
