import type { HistoryEvent } from "@/lib/history/types";
import type { StoredEpisode, StoredPlaylistEntry } from "@/lib/playlist/client";
import type { PriorityTopic } from "@/lib/priorities/types";
import type { StoredReviewEvent } from "@/lib/reviews/types";

/**
 * Everything the app used to keep in local files, read by the dev-only import page so the browser
 * can copy it into Firestore. Ids are deterministic (sqlite-<row id>, topic ids, episode ids), so
 * running the import again overwrites the same documents instead of adding copies.
 */
export type LocalData = {
  reviewEvents: (StoredReviewEvent & { docId: string })[];
  reviewSchedule: { topicId: number; nextReviewOn: string; updatedAt: string }[];
  priorities: PriorityTopic[];
  history: (Omit<HistoryEvent, "id"> & { docId: string })[];
  episodes: StoredEpisode[];
  playlist: StoredPlaylistEntry[];
  player: { lastEpisodeId: string | null; rate: number } | null;
  /** Files that weren't there or couldn't be read, with why. */
  problems: string[];
};
