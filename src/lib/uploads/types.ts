/** Largest file you can add (also enforced in storage.rules). */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export type UploadTopic = { id: number; name: string; chapter: string; category: string };

/** A file or photo (in Storage), a voice note (recorded in the app, in Storage), a link, or a podcast. */
export type ResourceKind = "file" | "voice" | "link" | "podcast";

/** Longest voice note: at the recorder's 64 kbit/s, 30 minutes is about 15 MB, well under MAX_UPLOAD_BYTES. */
export const MAX_VOICE_SECONDS = 30 * 60;

/** The image library a resource belongs to (shown on the Image library tab). */
export type LibraryKind = "ecg" | "imaging" | "algorithm";

export const LIBRARIES: { kind: LibraryKind; label: string; icon: string }[] = [
  { kind: "ecg", label: "ECG", icon: "🫀" },
  { kind: "imaging", label: "Imaging", icon: "🩻" },
  { kind: "algorithm", label: "Algorithm", icon: "🧭" },
];

export const libraryLabel = (kind: LibraryKind) => LIBRARIES.find((l) => l.kind === kind)?.label ?? kind;

/** What kind of link it is (links only, optional). */
export type LinkCategory = "article" | "guideline" | "howto";

export const LINK_CATEGORIES: { kind: LinkCategory; label: string; icon: string }[] = [
  { kind: "article", label: "Academic article", icon: "🎓" },
  { kind: "guideline", label: "Treatment guidelines", icon: "📋" },
  { kind: "howto", label: "Simple how-to", icon: "🛠️" },
];

export const linkCategoryLabel = (kind: LinkCategory) => LINK_CATEGORIES.find((c) => c.kind === kind)?.label ?? kind;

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
  /**
   * Shared with the community: a copy of its details is in community/{id} (see
   * src/lib/community/client.ts) and approved users can open its file. Never with containsPii.
   */
  shared?: boolean;
  /** Links: academic article, treatment guidelines or simple how-to. */
  linkCategory?: LinkCategory | null;
  /** In the ECG, Imaging or Algorithm library (null or missing: not in the library). */
  library?: LibraryKind | null;

  // Files, photos and voice notes (kinds "file" and "voice"), and a link's attached PDF (kind
  // "link", optional): the file is at storagePath in bucket.
  fileName?: string;
  contentType?: string;
  size?: number;
  /** uploads/{uid}/{uploadId}/{fileName} */
  storagePath?: string;
  /** Which Storage bucket holds the file (see PII_UPLOADS_BUCKET in ./config). */
  bucket?: string;
  /** "file" (chosen from disk) or "camera" (photo taken in the app). */
  source?: "file" | "camera";
  // Voice notes (kind "voice"): length of the recording.
  durationSeconds?: number;

  // Links (kind "link", required), podcasts (kind "podcast", optional), and the source of a
  // library file (kind "file", optional, e.g. the LITFL page an ECG came from).
  url?: string | null;
  // Podcasts (kind "podcast").
  podcastName?: string | null;
  episodeName?: string | null;
};

export type UploadedResource = StoredUpload & { id: string; kind: ResourceKind; status: ResourceStatus };

/** A resource with a file in Storage (a file, photo or voice note, or a link's PDF), with its Storage fields present. */
export type StoredFile = UploadedResource & { fileName: string; contentType: string; size: number; storagePath: string; bucket: string };

/** Whether it has a file in Storage: files, photos, voice notes, and links with a PDF attached. */
export const hasStoredFile = (r: UploadedResource): r is StoredFile => !!r.storagePath && !!r.bucket && !!r.contentType;

/** A link with a PDF attached. */
export const isLinkWithFile = (r: UploadedResource): r is StoredFile => r.kind === "link" && hasStoredFile(r);

/** A resource stored as a file (a file, photo or voice note), with its Storage fields present. */
export type FileResource = UploadedResource & {
  kind: "file" | "voice";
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

/** Pictures you can see in the Image library (images, not PDFs or other files). */
export const isImageFile = (r: UploadedResource) => isFileResource(r) && r.contentType.startsWith("image/");

/** What the Image library shows of yours: everything in the ECG, Imaging or Algorithm library, and every picture. */
export const inImageLibrary = (r: UploadedResource) => !!r.library || isImageFile(r);

/** Only files and links can be shared, and never with PII. */
export const canShare = (r: { kind: ResourceKind; containsPii: boolean }) => (r.kind === "file" || r.kind === "link") && !r.containsPii;

export const isFileResource = (r: UploadedResource): r is FileResource =>
  (r.kind === "file" || r.kind === "voice") && !!r.storagePath && !!r.bucket;

/** Links and podcasts: the kinds with a URL instead of a file. */
export const hasUrl = (r: UploadedResource) => r.kind === "link" || r.kind === "podcast";

/** "2:05", "1:02:05". */
export function formatDuration(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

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
