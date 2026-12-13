/** Largest file you can add (also enforced in storage.rules). */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export type UploadTopic = { id: number; name: string; chapter: string; category: string };

/** A file or photo (in Storage), a link, or a podcast you want to remember. */
export type ResourceKind = "file" | "link" | "podcast";

/** "inbox": waiting for you to review and file under topics. "sorted": done. */
export type ResourceStatus = "inbox" | "sorted";

/**
 * users/{uid}/uploads/{id} in Firestore. Documents from before links and the inbox existed have
 * no kind (they're files) and no status (sorted if they have topics): see normaliseResource.
 */
export type StoredUpload = {
  kind?: ResourceKind;
  /** The topics it's about, for queries ("resources for topic 12"). May be empty. */
  topicIds: number[];
  /** Copied names and chapters, so the link still reads right if the syllabus changes. */
  topics: UploadTopic[];
  title: string;
  notes: string | null;
  /** Ticked "Contains PII": patient names, ID numbers, faces, folder numbers... */
  containsPii: boolean;
  createdAt: string;
  status?: ResourceStatus;
  sortedAt?: string | null;

  // Files and photos (kind "file"): the file is at storagePath in bucket.
  fileName?: string;
  contentType?: string;
  size?: number;
  /** uploads/{uid}/{uploadId}/{fileName} */
  storagePath?: string;
  /** Which Storage bucket holds the file (see PII_UPLOADS_BUCKET in ./config). */
  bucket?: string;
  /** "file" (chosen from disk) or "camera" (photo taken in the app). */
  source?: "file" | "camera";

  // Links (kind "link", required) and podcasts (kind "podcast", optional).
  url?: string | null;
  // Podcasts (kind "podcast").
  podcastName?: string | null;
  episodeName?: string | null;
};

export type UploadedResource = StoredUpload & { id: string; kind: ResourceKind; status: ResourceStatus };

/** A file resource, with its Storage fields present. */
export type FileResource = UploadedResource & {
  kind: "file";
  fileName: string;
  contentType: string;
  size: number;
  storagePath: string;
  bucket: string;
};

export function normaliseResource(id: string, data: StoredUpload): UploadedResource {
  const topics = data.topics ?? [];
  return {
    ...data,
    id,
    topics,
    topicIds: data.topicIds ?? topics.map((t) => t.id),
    kind: data.kind ?? "file",
    status: data.status ?? (topics.length > 0 ? "sorted" : "inbox"),
  };
}

export const isFileResource = (r: UploadedResource): r is FileResource => r.kind === "file" && !!r.storagePath && !!r.bucket;

/** Only http(s) links are saved (and opened). Returns the normalised URL or null. */
export function cleanUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
