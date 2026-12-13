export const PRIORITIES = ["high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

/**
 * A topic on the review list, with free-text notes. The list is kept in the order Carl
 * arranges it, which is the order to review in.
 */
export type PriorityTopic = {
  id: string;
  title: string;
  notes: string;
  priority: Priority;
  /** Slug of the Part II syllabus topic this relates to, if any. */
  syllabusTopic: string | null;
  done: boolean;
  createdAt: string;
  updatedAt: string;
};

export type PriorityTopicInput = Pick<PriorityTopic, "title" | "notes" | "priority" | "syllabusTopic">;

/** Where to put a new item, or where to move an existing one. */
export type ListPosition = "top" | "bottom";
export type MoveDirection = ListPosition | "up" | "down";

/** Identifies a syllabus entry on the review list, so the topics page can mark what's already added. */
export function reviewKey(title: string, syllabusTopic: string | null): string {
  return `${syllabusTopic ?? ""}::${title.trim().toLowerCase()}`;
}

/** What a change to your lists reports back: ok with an optional message, or an error. */
export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };
