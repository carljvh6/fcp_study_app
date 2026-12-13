"use client";

import { getMetadata, getStorage, listAll, ref } from "firebase/storage";
import { getAuth, getFirebaseApp } from "@/lib/firebase/client";
import { firebaseConfig } from "@/lib/firebase/config";
import { BOOKS_FOLDER, type Textbook } from "@/lib/textbooks";

/**
 * Textbook PDFs in the browser: read from the private Storage bucket as the signed-in user, and
 * optionally kept on this device for offline reading.
 *
 * Reads send your Firebase ID token (Authorization: Firebase <token>), so storage.rules decide
 * every request; no shareable download URLs are made. The Storage endpoint allows this
 * cross-origin, with Range requests, and exposes Content-Range, so PDF.js can load just the parts
 * of a book it needs.
 */

const PATHS_KEY = "textbook-storage-paths";

/** The book's object path in the bucket: storagePath, else the first PDF in books/ whose name matches. */
export async function resolveBookPath(book: Textbook): Promise<string> {
  if (book.storagePath) return book.storagePath;
  const remembered = JSON.parse(localStorage.getItem(PATHS_KEY) ?? "{}") as Record<string, string>;
  if (remembered[book.slug]) return remembered[book.slug];
  const { items } = await listAll(ref(getStorage(getFirebaseApp()), BOOKS_FOLDER));
  const found = items.find((item) => item.name.toLowerCase().endsWith(".pdf") && book.match.test(item.name));
  if (!found) {
    throw new Error(
      `No PDF for this book in ${BOOKS_FOLDER}/ in Firebase Storage (looked for a name matching ${book.match}). Upload it there.`,
    );
  }
  localStorage.setItem(PATHS_KEY, JSON.stringify({ ...remembered, [book.slug]: found.fullPath }));
  return found.fullPath;
}

/** Forget remembered paths, e.g. after a book was renamed in the bucket. */
export function forgetBookPath(book: Textbook) {
  const remembered = JSON.parse(localStorage.getItem(PATHS_KEY) ?? "{}") as Record<string, string>;
  delete remembered[book.slug];
  localStorage.setItem(PATHS_KEY, JSON.stringify(remembered));
}

/** Size of the book's PDF in the bucket, in bytes. */
export async function remoteBookSize(book: Textbook): Promise<number> {
  return (await getMetadata(ref(getStorage(getFirebaseApp()), await resolveBookPath(book)))).size;
}

export const objectUrl = (path: string) =>
  `https://firebasestorage.googleapis.com/v0/b/${firebaseConfig.storageBucket}/o/${encodeURIComponent(path)}?alt=media`;

async function authorizedFetch(path: string, init: RequestInit = {}) {
  const user = getAuth().currentUser;
  if (!user) throw new Error("You're not signed in.");
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Firebase ${await user.getIdToken()}`);
  let res: Response;
  try {
    res = await fetch(objectUrl(path), { ...init, headers });
  } catch (err) {
    // A network error, or the browser blocking the response because the bucket's CORS setting
    // doesn't allow this origin, Range or Authorization (fetch gives a TypeError either way).
    if (err instanceof TypeError) {
      throw new Error(
        navigator.onLine
          ? "Couldn't fetch the book (check the bucket's CORS setting, see README)."
          : "Couldn't fetch the book: you're offline.",
      );
    }
    throw err;
  }
  if (res.status === 403) throw new Error("Firebase Storage refused access to this book (check storage.rules and your sign-in).");
  if (res.status === 404) throw new Error(`${path} isn't in Firebase Storage.`);
  if (!res.ok && res.status !== 206) throw new Error(`Couldn't load the book: HTTP ${res.status}.`);
  return res;
}

/** Bytes begin..end-1 of the book, and the book's total size (from Content-Range). */
export async function fetchRange(path: string, begin: number, end: number, signal?: AbortSignal) {
  const res = await authorizedFetch(path, { headers: { Range: `bytes=${begin}-${end - 1}` }, signal });
  const data = new Uint8Array(await res.arrayBuffer());
  const total = Number(res.headers.get("Content-Range")?.split("/")[1] ?? res.headers.get("Content-Length") ?? data.length);
  return { data, total };
}

// ---- Offline copies, in the Cache API ----

const CACHE = "textbooks-v1";
const cacheKey = (book: Textbook) => `/offline-textbooks/${book.slug}.pdf`;

const cacheAvailable = () => typeof caches !== "undefined";

/** The copy on this device, if there is one. */
export async function getOfflineCopy(book: Textbook): Promise<Blob | null> {
  if (!cacheAvailable()) return null;
  const res = await (await caches.open(CACHE)).match(cacheKey(book));
  return res ? res.blob() : null;
}

export async function offlineCopySize(book: Textbook): Promise<number | null> {
  if (!cacheAvailable()) return null;
  const res = await (await caches.open(CACHE)).match(cacheKey(book));
  if (!res) return null;
  const length = Number(res.headers.get("Content-Length"));
  return length > 0 ? length : (await res.blob()).size;
}

/**
 * Download the whole book to this device. Asks the browser to keep the site's storage
 * (navigator.storage.persist()) so it isn't cleared when space runs low.
 */
export async function downloadForOffline(book: Textbook, onProgress: (bytes: number, total: number | null) => void, signal: AbortSignal) {
  if (!cacheAvailable()) throw new Error("This browser can't keep files for offline use.");
  await navigator.storage?.persist?.().catch(() => false);
  const res = await authorizedFetch(await resolveBookPath(book), { signal });
  if (!res.body) throw new Error("The download didn't start.");
  const total = Number(res.headers.get("Content-Length")) || null;
  let received = 0;
  const counted = res.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        onProgress(received, total);
        controller.enqueue(chunk);
      },
    }),
  );
  const headers: Record<string, string> = { "Content-Type": "application/pdf" };
  if (total) headers["Content-Length"] = String(total);
  // cache.put only completes once the whole stream has been read and stored.
  await (await caches.open(CACHE)).put(cacheKey(book), new Response(counted, { headers }));
  return received;
}

export async function removeOfflineCopy(book: Textbook) {
  if (cacheAvailable()) await (await caches.open(CACHE)).delete(cacheKey(book));
}
