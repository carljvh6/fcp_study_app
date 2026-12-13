/** Largest file you can add (also enforced in storage.rules). */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export type UploadTopic = { id: number; name: string; chapter: string; category: string };

/** users/{uid}/uploads/{uploadId} in Firestore. The file is at storagePath in bucket. */
export type StoredUpload = {
  /** The topics it's about, for queries ("uploads for topic 12"). */
  topicIds: number[];
  /** Copied names and chapters, so the link still reads right if the syllabus changes. */
  topics: UploadTopic[];
  title: string;
  notes: string | null;
  fileName: string;
  contentType: string;
  size: number;
  /** uploads/{uid}/{uploadId}/{fileName} */
  storagePath: string;
  /** Which Storage bucket holds the file (see PII_UPLOADS_BUCKET in ./config). */
  bucket: string;
  /** Ticked "Contains PII" when uploading: patient names, ID numbers, faces, folder numbers... */
  containsPii: boolean;
  /** "file" (chosen from disk) or "camera" (photo taken in the app). */
  source: "file" | "camera";
  createdAt: string;
};

export type UploadedResource = StoredUpload & { id: string };
