"use client";

import { getMetadata, getStorage, listAll, ref } from "firebase/storage";
import { getAuth, getFirebaseApp } from "@/lib/firebase/client";
import { objectUrl } from "@/lib/textbook-storage";
import type { IndexStatus, TextbookSearchResult, WorkerRequest, WorkerResponse } from "./shared";

/**
 * Textbook search on this device. The full-text index (db/textbook_search.sqlite) lives in the
 * private Storage bucket under index/; it's downloaded once as the signed-in user and searched by
 * SQLite in a Web Worker, so the deployed server never holds the books' text.
 */

export const INDEX_FOLDER = "index";
/** Which bucket file the copy on this device came from, to notice a rebuilt index. */
const VERSION_KEY = "textbook-search-index";

type Installed = { path: string; generation: string; updated: string; size: number };
export type RemoteIndex = Installed;

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; onProgress?: (r: number, t: number | null) => void }>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("./search.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const m = event.data;
      const p = pending.get(m.id);
      if (!p) return;
      if (m.type === "progress") return p.onProgress?.(m.received, m.total);
      pending.delete(m.id);
      if (m.type === "result") p.resolve(m.value);
      else p.reject(new Error(m.error));
    };
  }
  return worker;
}

type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;
function ask<T>(message: WithoutId<WorkerRequest>, onProgress?: (r: number, t: number | null) => void): Promise<T> {
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject, onProgress });
    getWorker().postMessage({ ...message, id });
  });
}

/** Stop the worker (e.g. to cancel a download); the next call starts a fresh one. */
function restartWorker() {
  worker?.terminate();
  worker = null;
  for (const p of pending.values()) p.reject(new Error("Cancelled."));
  pending.clear();
}

export function searchOnDevice(query: string, book?: string) {
  return ask<TextbookSearchResult>({ type: "search", query, book });
}

/** The first .sqlite file under index/ in the bucket, with its version (generation) and size. */
export async function remoteIndex(): Promise<RemoteIndex> {
  const storage = getStorage(getFirebaseApp());
  const { items } = await listAll(ref(storage, INDEX_FOLDER));
  const item = items.filter((i) => i.name.toLowerCase().endsWith(".sqlite")).sort((a, b) => a.name.localeCompare(b.name))[0];
  if (!item) throw new Error(`No search index in ${INDEX_FOLDER}/ in Firebase Storage. Upload db/textbook_search.sqlite there.`);
  const meta = await getMetadata(item);
  return { path: item.fullPath, generation: meta.generation, updated: meta.updated, size: meta.size };
}

export function installedVersion(): Installed | null {
  try {
    return JSON.parse(localStorage.getItem(VERSION_KEY) ?? "null") as Installed | null;
  } catch {
    return null;
  }
}

export async function indexStatus(): Promise<IndexStatus & { version: Installed | null }> {
  const status = await ask<IndexStatus>({ type: "status" });
  if (!status.installed) localStorage.removeItem(VERSION_KEY);
  return { ...status, version: status.installed ? installedVersion() : null };
}

/** Download the index into this device's private file system (replacing an older copy). */
export async function downloadIndex(remote: RemoteIndex, onProgress: (received: number, total: number | null) => void) {
  const user = getAuth().currentUser;
  if (!user) throw new Error("You're not signed in.");
  await navigator.storage?.persist?.().catch(() => false);
  localStorage.removeItem(VERSION_KEY);
  const status = await ask<IndexStatus>({ type: "download", url: objectUrl(remote.path), token: await user.getIdToken() }, onProgress);
  localStorage.setItem(VERSION_KEY, JSON.stringify(remote));
  return status;
}

export async function cancelDownload() {
  restartWorker();
  await removeIndex();
}

export async function removeIndex() {
  localStorage.removeItem(VERSION_KEY);
  return ask<IndexStatus>({ type: "remove" });
}
