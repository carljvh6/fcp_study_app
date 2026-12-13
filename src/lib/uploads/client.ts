"use client";

import { deleteDoc, doc, onSnapshot, orderBy, query, setDoc } from "firebase/firestore";
import { deleteObject, getBlob, getStorage, ref, uploadBytesResumable, type UploadTask } from "firebase/storage";
import { getFirebaseApp } from "@/lib/firebase/client";
import { currentUid, userCollection, userDoc } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import { bucketFor, UPLOADS_FOLDER } from "./config";
import { MAX_UPLOAD_BYTES, type StoredUpload, type UploadedResource, type UploadTopic } from "./types";

/**
 * Resources you add yourself, straight from the browser: the file goes to Firebase Storage
 * (uploads/{uid}/{uploadId}/{file name}) and its details to Firestore
 * (users/{uid}/uploads/{uploadId}). Nothing passes through the app's server.
 */

const storageFor = (bucket: string) => getStorage(getFirebaseApp(), `gs://${bucket}`);
const fileRef = (u: Pick<StoredUpload, "bucket" | "storagePath">) => ref(storageFor(u.bucket), u.storagePath);

/** Your uploads, newest first, kept up to date. */
export function useUploads() {
  return useLive<UploadedResource[]>(
    (next, fail) =>
      onSnapshot(
        query(userCollection("uploads"), orderBy("createdAt", "desc")),
        (snap) => next(snap.docs.map((d) => ({ id: d.id, ...(d.data() as StoredUpload) }))),
        fail,
      ),
    [],
  );
}

/** Keep the name readable but safe as one path segment. */
function safeFileName(name: string) {
  const cleaned = name.replace(/[/\\\u0000-\u001f]/g, "_").trim().slice(0, 200);
  return cleaned || "file";
}

export type UploadInput = {
  file: Blob & { name?: string };
  fileName: string;
  title: string;
  notes: string | null;
  containsPii: boolean;
  source: "file" | "camera";
  /** The topics it's about (from the topic picker, which gets them from the server). */
  topics: UploadTopic[];
  /** Fixed id (the dev import uses one per old row, so running it twice doesn't add copies). */
  uploadId?: string;
  createdAt?: string;
};

/**
 * Upload a file and, once it's in Storage, save its details. Returns the task (for cancel())
 * and a promise of the new upload's id.
 */
export function startUpload(input: UploadInput, onProgress: (sent: number, total: number) => void): { task: UploadTask; done: Promise<string> } {
  if (input.file.size > MAX_UPLOAD_BYTES) throw new Error(`That file is over ${MAX_UPLOAD_BYTES / 1024 ** 2} MB.`);
  const topics = [...new Map(input.topics.map((t) => [t.id, { id: t.id, name: t.name, chapter: t.chapter, category: t.category }])).values()];
  if (topics.length === 0) throw new Error("Pick at least one topic.");
  const uid = currentUid();
  const uploadId = input.uploadId ?? doc(userCollection("uploads")).id;
  const fileName = safeFileName(input.fileName);
  const bucket = bucketFor(input.containsPii);
  const storagePath = `${UPLOADS_FOLDER}/${uid}/${uploadId}/${fileName}`;
  const contentType = input.file.type || "application/octet-stream";
  const task = uploadBytesResumable(fileRef({ bucket, storagePath }), input.file, {
    contentType,
    contentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
  });
  const done = new Promise<string>((resolve, reject) => {
    task.on(
      "state_changed",
      (s) => onProgress(s.bytesTransferred, s.totalBytes),
      reject,
      () => {
        const data: StoredUpload = {
          topicIds: topics.map((t) => t.id),
          topics,
          title: input.title.trim().slice(0, 300) || fileName,
          notes: input.notes?.trim().slice(0, 5000) || null,
          fileName,
          contentType,
          size: input.file.size,
          storagePath,
          bucket,
          containsPii: input.containsPii,
          source: input.source,
          createdAt: input.createdAt ?? new Date().toISOString(),
        };
        // Wait for the server here: the file is already uploaded, so this needs to be online anyway.
        setDoc(userDoc("uploads", uploadId), data).then(() => resolve(uploadId), reject);
      },
    );
  });
  return { task, done };
}

/** Delete the details and the file. */
export async function deleteUpload(u: UploadedResource) {
  await deleteDoc(userDoc("uploads", u.id));
  await deleteObject(fileRef(u)).catch((err: { code?: string }) => {
    if (err?.code !== "storage/object-not-found") throw err;
  });
}

/** Shown in the browser. Anything else downloads, so an uploaded page can't run as part of the app. */
const INLINE = /^(image\/(jpeg|png|webp|gif|avif)|application\/pdf|text\/plain|audio\/[\w.+-]+|video\/[\w.+-]+)$/;

/** The file's bytes, read with your ID token through the Storage SDK (no shareable link is made). */
export async function uploadBlob(u: StoredUpload): Promise<Blob> {
  const blob = await getBlob(fileRef(u));
  return new Blob([blob], { type: INLINE.test(u.contentType) ? u.contentType : "application/octet-stream" });
}

/** Open the file in a new tab (or download it, for types that shouldn't be shown). */
export async function openUpload(u: StoredUpload) {
  const inline = INLINE.test(u.contentType);
  // Open the tab now, while the click still counts as a user action, then point it at the file.
  const win = inline ? window.open("", "_blank") : null;
  try {
    const url = URL.createObjectURL(await uploadBlob(u));
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    if (win) {
      win.location.href = url;
    } else {
      const a = document.createElement("a");
      a.href = url;
      a.download = u.fileName;
      a.click();
    }
  } catch (err) {
    win?.close();
    throw err;
  }
}
