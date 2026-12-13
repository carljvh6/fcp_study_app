import type { HistoryEvent } from "@/lib/history/types";
import type { StoredEpisode, StoredPlaylistEntry } from "@/lib/playlist/client";
import type { PriorityTopic } from "@/lib/priorities/types";
import type { StoredReviewEvent } from "@/lib/reviews/types";
import type { UploadTopic } from "@/lib/uploads/types";

/** An old upload (data/uploads.sqlite + its file in data/uploads/), with the file as base64. */
export type LocalUpload = {
  docId: string;
  fileName: string;
  contentType: string;
  base64: string;
  title: string;
  notes: string | null;
  containsPii: boolean;
  source: "file" | "camera";
  createdAt: string;
  topics: UploadTopic[];
};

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
  uploads: LocalUpload[];
  /** Files that weren't there or couldn't be read, with why. */
  problems: string[];
};
