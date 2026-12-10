export const REVIEW_DEPTHS = ["brief", "medium", "thorough"] as const;
export type ReviewDepth = (typeof REVIEW_DEPTHS)[number];

/** One time you reviewed a topic. */
export type ReviewEvent = {
  id: number;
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
