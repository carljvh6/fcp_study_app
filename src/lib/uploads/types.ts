export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export type UploadTopic = { id: number; name: string; chapter: string; category: string };

export type UploadedResource = {
  id: number;
  title: string;
  notes: string | null;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  /** Ticked "Contains PII" when uploading: patient names, ID numbers, faces, folder numbers... */
  containsPii: boolean;
  /** "file" (chosen from disk) or "camera" (photo taken in the app). */
  source: "file" | "camera";
  uploadedAt: string;
  topics: UploadTopic[];
};
