"use client";

import { deleteDoc, doc, onSnapshot, orderBy, query, setDoc, updateDoc } from "firebase/firestore";
import { deleteObject, getBlob, getStorage, ref, uploadBytesResumable, type UploadTask } from "firebase/storage";
import { getFirebaseApp } from "@/lib/firebase/client";
import { currentUid, userCollection, userDoc } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import { publishToCommunity, removeFromCommunity } from "@/lib/community/client";
import { deleteCachedFile, getCachedFile, putCachedFile, uploadKey } from "@/lib/offline/files";
import { getOfflineSettings } from "@/lib/offline/settings";
import { bucketFor, UPLOADS_FOLDER } from "./config";
import {
  canShare,
  hasStoredFile,
  MAX_UPLOAD_BYTES,
  normaliseResource,
  type LibraryKind,
  type LinkCategory,
  type StoredFile,
  type ResourceStatus,
  type StoredUpload,
  type UploadedResource,
  type UploadTopic,
} from "./types";

/**
 * Resources you add yourself, straight from the browser: files, photos and voice notes go to
 * Firebase Storage (uploads/{uid}/{uploadId}/{file name}); every resource (file, voice note, link or podcast) has its details in
 * Firestore (users/{uid}/uploads/{uploadId}). Nothing passes through the app's server.
 *
 * Topics are optional when you add something: without them it starts in your Inbox
 * (status "inbox") until you file it.
 */

const storageFor = (bucket: string) => getStorage(getFirebaseApp(), `gs://${bucket}`);
const fileRef = (u: { bucket: string; storagePath: string }) => ref(storageFor(u.bucket), u.storagePath);

const now = () => new Date().toISOString();
const logFailure = (what: string) => (err: unknown) => console.warn(`Firestore: couldn't ${what}:`, err);

/** Topics without duplicates, with just the fields we keep. */
const cleanTopics = (topics: UploadTopic[]) => [
  ...new Map(topics.map((t) => [t.id, { id: t.id, name: t.name, chapter: t.chapter, category: t.category }])).values(),
];

/** New resources without topics wait in the Inbox. */
const statusFor = (topics: UploadTopic[]): { status: ResourceStatus; sortedAt: string | null } =>
  topics.length > 0 ? { status: "sorted", sortedAt: now() } : { status: "inbox", sortedAt: null };

/** Your uploads, newest first, kept up to date. */
export function useUploads() {
  return useLive<UploadedResource[]>(
    (next, fail) =>
      onSnapshot(
        query(userCollection("uploads"), orderBy("createdAt", "desc")),
        (snap) => next(snap.docs.map((d) => normaliseResource(d.id, d.data() as StoredUpload))),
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
  /** "file" (default) for files and photos, "voice" for a recording made in the app, "link" for a link with its PDF. */
  kind?: "file" | "voice" | "link";
  /** Links: what kind of link it is. */
  linkCategory?: LinkCategory | null;
  /** Voice notes: the recording's length. */
  durationSeconds?: number;
  file: Blob & { name?: string };
  fileName: string;
  title: string;
  notes: string | null;
  containsPii: boolean;
  source: "file" | "camera";
  /** The topics it's about (from the topic picker, which gets them from the server). May be empty. */
  topics: UploadTopic[];
  /** The ECG or Imaging library, if it belongs in one. */
  library?: LibraryKind | null;
  /** Where it came from (library files), already cleaned with cleanUrl. */
  url?: string | null;
  /** Share it with the community (ignored with containsPii). */
  shared?: boolean;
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
  const topics = cleanTopics(input.topics);
  const uid = currentUid();
  const uploadId = input.uploadId ?? doc(userCollection("uploads")).id;
  const fileName = safeFileName(input.fileName);
  const bucket = bucketFor(input.containsPii);
  const storagePath = `${UPLOADS_FOLDER}/${uid}/${uploadId}/${fileName}`;
  // Without parameters ("audio/webm;codecs=opus" → "audio/webm"), so the type is recognised when opened.
  const contentType = input.file.type.split(";")[0].trim() || "application/octet-stream";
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
          kind: input.kind ?? "file",
          ...(input.kind === "voice" ? { durationSeconds: Math.round(input.durationSeconds ?? 0) } : {}),
          ...statusFor(topics),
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
          ...(input.library ? { library: input.library } : {}),
          ...(input.url ? { url: input.url } : {}),
          ...(input.kind === "link" ? { linkCategory: input.linkCategory ?? null } : {}),
          ...(input.shared && !input.containsPii ? { shared: true } : {}),
          createdAt: input.createdAt ?? new Date().toISOString(),
        };
        // Wait for the server here: the file is already uploaded, so this needs to be online anyway.
        setDoc(userDoc("uploads", uploadId), data).then(() => {
          if (data.shared) publishToCommunity(uploadId, data);
          resolve(uploadId);
        }, reject);
      },
    );
  });
  return { task, done };
}

export type NoteInput = {
  kind: "link" | "podcast";
  title: string;
  notes: string | null;
  url: string | null;
  podcastName?: string | null;
  episodeName?: string | null;
  containsPii: boolean;
  topics: UploadTopic[];
  library?: LibraryKind | null;
  shared?: boolean;
  linkCategory?: LinkCategory | null;
};

/**
 * Save a link or a podcast. Not awaited for the server, so it also works offline (Firestore sends
 * it when you're back online). Returns the new resource's id.
 */
export function saveNote(input: NoteInput): string {
  const topics = cleanTopics(input.topics);
  const docRef = doc(userCollection("uploads"));
  const title = input.title.trim() || (input.kind === "podcast" ? [input.podcastName, input.episodeName].filter(Boolean).join(": ") : input.url) || "Untitled";
  const data: StoredUpload = {
    kind: input.kind,
    ...statusFor(topics),
    topicIds: topics.map((t) => t.id),
    topics,
    title: title.slice(0, 300),
    notes: input.notes?.trim().slice(0, 5000) || null,
    url: input.url,
    podcastName: input.kind === "podcast" ? input.podcastName?.trim().slice(0, 300) || null : null,
    episodeName: input.kind === "podcast" ? input.episodeName?.trim().slice(0, 300) || null : null,
    containsPii: input.containsPii,
    ...(input.library ? { library: input.library } : {}),
    ...(input.shared && input.kind === "link" && !input.containsPii ? { shared: true } : {}),
    ...(input.kind === "link" ? { linkCategory: input.linkCategory ?? null } : {}),
    createdAt: now(),
  };
  setDoc(docRef, data).catch(logFailure("save the resource"));
  if (data.shared) publishToCommunity(docRef.id, data);
  return docRef.id;
}

export type ResourceChanges = Partial<Pick<StoredUpload, "title" | "notes" | "containsPii" | "url" | "podcastName" | "episodeName" | "library" | "shared" | "linkCategory">> & {
  topics?: UploadTopic[];
  status?: ResourceStatus;
};

/**
 * Edit a resource (title, notes, topics, PII, sharing, done sorting...). Works offline too. Pass
 * the resource as it was, so its shared copy in the community library is kept up to date.
 */
export function updateResource(id: string, changes: ResourceChanges, current?: UploadedResource) {
  const patch: Record<string, unknown> = { ...changes, updatedAt: now() };
  if (changes.topics) {
    const topics = cleanTopics(changes.topics);
    patch.topics = topics;
    patch.topicIds = topics.map((t) => t.id);
  }
  if (changes.status) patch.sortedAt = changes.status === "sorted" ? now() : null;
  if (typeof changes.title === "string") patch.title = changes.title.trim().slice(0, 300) || "Untitled";
  if (changes.notes !== undefined) patch.notes = changes.notes?.trim().slice(0, 5000) || null;
  if (current) {
    const merged = { ...current, ...patch } as UploadedResource;
    if (merged.shared && canShare(merged)) {
      publishToCommunity(id, merged);
    } else if (current.shared || merged.shared) {
      // Unshared, or it now has PII: take it out of the community library.
      patch.shared = false;
      removeFromCommunity(id);
    }
  }
  updateDoc(userDoc("uploads", id), patch).catch(logFailure("update the resource"));
}

/**
 * Attach a PDF to a link you've already saved (or replace its PDF). Uploads it to the link's own
 * folder, then records it; the old PDF is deleted. Returns the task (for cancel()) and a promise.
 */
export function attachPdf(r: UploadedResource, file: File, onProgress: (sent: number, total: number) => void): { task: UploadTask; done: Promise<void> } {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error(`That file is over ${MAX_UPLOAD_BYTES / 1024 ** 2} MB.`);
  const fileName = safeFileName(file.name || "document.pdf");
  const bucket = bucketFor(r.containsPii);
  const storagePath = `${UPLOADS_FOLDER}/${currentUid()}/${r.id}/${fileName}`;
  const contentType = file.type.split(";")[0].trim() || "application/pdf";
  const task = uploadBytesResumable(fileRef({ bucket, storagePath }), file, {
    contentType,
    contentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
  });
  const done = new Promise<void>((resolve, reject) => {
    task.on(
      "state_changed",
      (s) => onProgress(s.bytesTransferred, s.totalBytes),
      reject,
      () => {
        const fields = { fileName, contentType, size: file.size, storagePath, bucket, source: "file" as const, updatedAt: now() };
        updateDoc(userDoc("uploads", r.id), fields).then(async () => {
          if (r.shared && canShare(r)) publishToCommunity(r.id, { ...r, ...fields });
          // The old PDF, if it had another name or bucket.
          forgetOfflineCopy(r);
          if (hasStoredFile(r) && (r.storagePath !== storagePath || r.bucket !== bucket)) {
            await deleteObject(fileRef(r)).catch(() => undefined);
          }
          resolve();
        }, reject);
      },
    );
  });
  return { task, done };
}

/** Take the PDF off a link (the link stays). */
export async function removePdf(r: UploadedResource) {
  if (!hasStoredFile(r)) return;
  forgetOfflineCopy(r);
  const cleared = { fileName: null, contentType: null, size: null, storagePath: null, bucket: null, source: null, updatedAt: now() };
  await updateDoc(userDoc("uploads", r.id), cleared);
  if (r.shared && canShare(r)) {
    publishToCommunity(r.id, { ...r, fileName: undefined, contentType: undefined, size: undefined, storagePath: undefined, bucket: undefined, source: undefined });
  }
  await deleteObject(fileRef(r)).catch((err: { code?: string }) => {
    if (err?.code !== "storage/object-not-found") throw err;
  });
}

/** Delete the details and, for a file, the file. */
export async function deleteUpload(u: UploadedResource) {
  // Not awaited for the server, so deleting works offline too (the file waits until you're online).
  if (u.shared) removeFromCommunity(u.id);
  deleteDoc(userDoc("uploads", u.id)).catch(logFailure("delete the resource"));
  forgetOfflineCopy(u);
  if (!hasStoredFile(u)) return;
  await deleteObject(fileRef(u)).catch((err: { code?: string }) => {
    if (err?.code !== "storage/object-not-found") throw err;
  });
}

/** Shown in the browser. Anything else downloads, so an uploaded page can't run as part of the app. */
const INLINE = /^(image\/(jpeg|png|webp|gif|avif)|application\/pdf|text\/plain|audio\/[\w.+-]+|video\/[\w.+-]+)$/;

/**
 * The file's bytes: the copy kept on this device if there is one (Offline tab), else read with
 * your ID token through the Storage SDK (no shareable link is made). With "Keep everything on this
 * device" on, a file read from Storage is kept here too.
 */
async function storedBytes(u: StoredFile): Promise<Blob> {
  const key = uploadKey(u.storagePath);
  const kept = await getCachedFile(key).catch(() => null);
  if (kept) return kept;
  const blob = await getBlob(fileRef(u));
  if (getOfflineSettings().keepEverything) putCachedFile(key, blob).catch(() => undefined);
  return blob;
}

/** Keep the file on this device for offline use (if it isn't already). */
export async function keepUploadOffline(u: StoredFile) {
  const key = uploadKey(u.storagePath);
  if (await getCachedFile(key)) return false;
  await putCachedFile(key, await getBlob(fileRef(u)));
  return true;
}

const forgetOfflineCopy = (u: UploadedResource) => {
  if (hasStoredFile(u)) deleteCachedFile(uploadKey(u.storagePath)).catch(() => undefined);
};

/** The file's bytes, for showing in the app. */
export async function uploadBlob(u: StoredFile): Promise<Blob> {
  const blob = await storedBytes(u);
  return new Blob([blob], { type: INLINE.test(u.contentType) ? u.contentType : "application/octet-stream" });
}

/** The file as a named File with its real type, for handing to the phone's share sheet. */
export async function uploadFile(u: StoredFile): Promise<File> {
  const blob = await storedBytes(u);
  return new File([blob], u.fileName, { type: u.contentType || blob.type || "application/octet-stream" });
}

/** Open the file in a new tab (or download it, for types that shouldn't be shown). */
export async function openUpload(u: StoredFile) {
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
