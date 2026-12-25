"use client";

import { getDoc, getDocs } from "firebase/firestore";
import { useSyncExternalStore } from "react";
import { downloadIndex, indexStatus, remoteIndex, removeIndex } from "@/lib/device-search/client";
import { userCollection, userDoc } from "@/lib/firebase/firestore";
import { keepGuidelineOffline, listGuidelinePdfIds } from "@/lib/guidelines/client";
import { downloadForOffline, offlineCopySize, removeOfflineCopy } from "@/lib/textbook-storage";
import { TEXTBOOKS } from "@/lib/textbooks";
import { keepUploadOffline } from "@/lib/uploads/client";
import { hasStoredFile, normaliseResource, type StoredUpload } from "@/lib/uploads/types";
import { cachedGuidelineIds, clearCachedFiles, clearCachedJson, deleteCachedFile, guidelineKey, listCachedFiles, uploadKey } from "./files";
import { removeAllEpisodes } from "./podcasts";
import { saveTopicResources } from "./topic-resources";

/**
 * "Keep everything on this device": downloads every resource the app has for you, and on later
 * runs only what's new or changed (and drops copies of things that were deleted):
 *
 *   pages       every tab of the app (the service worker's cache), so it opens offline
 *   data        your saved data in Firestore (review list, reviews, history, playlist, inbox...),
 *               read once so Firestore's offline cache on this device holds all of it
 *   topics      every topic box (textbook pages and podcast episodes per topic)
 *   files       your own files: photos, PDFs, voice notes, links' PDFs
 *   guidelines  the treatment guideline PDFs         (if you may read the textbooks)
 *   index       the textbook search index            (if you may read the textbooks)
 *   textbooks   both textbooks, the biggest, last    (if you may read the textbooks)
 *
 * Podcast episodes aren't part of it: download them one by one, or let the playlist download on Wi-Fi.
 */

export type StepId = "pages" | "data" | "topics" | "files" | "guidelines" | "index" | "textbooks";
export type StepState = { status: "waiting" | "running" | "done" | "skipped" | "error"; detail: string };

export const STEPS: { id: StepId; label: string; books?: boolean }[] = [
  { id: "pages", label: "App pages" },
  { id: "data", label: "Your saved data" },
  { id: "topics", label: "Topic boxes" },
  { id: "files", label: "Your files, photos and voice notes" },
  { id: "guidelines", label: "Treatment guideline PDFs", books: true },
  { id: "index", label: "Textbook search index", books: true },
  { id: "textbooks", label: "Textbooks", books: true },
];

const LAST_SYNC_KEY = "offline-last-sync";

export function lastSync(): string | null {
  return typeof localStorage === "undefined" ? null : localStorage.getItem(LAST_SYNC_KEY);
}

type SyncState = { running: boolean; steps: Partial<Record<StepId, StepState>>; lastSync: string | null; error: string | null };

let state: SyncState = { running: false, steps: {}, lastSync: lastSync(), error: null };
let abort: AbortController | null = null;
const listeners = new Set<() => void>();

function set(change: Partial<SyncState>) {
  state = { ...state, ...change };
  for (const l of listeners) l();
}
function setStep(id: StepId, status: StepState["status"], detail = "") {
  set({ steps: { ...state.steps, [id]: { status, detail } } });
}

const serverState: SyncState = { running: false, steps: {}, lastSync: null, error: null };
export function useOfflineSync(): SyncState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => serverState,
  );
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const mb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;

/** Ask the service worker to save every tab again. */
async function savePages() {
  if (!("serviceWorker" in navigator) || !navigator.serviceWorker.controller) return "skipped";
  const reg = await navigator.serviceWorker.ready;
  const worker = reg.active;
  if (!worker) return "skipped";
  await new Promise<void>((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => reject(new Error("The app's offline helper didn't answer.")), 120_000);
    channel.port1.onmessage = (e: MessageEvent<{ ok: boolean; error?: string }>) => {
      clearTimeout(timer);
      if (e.data.ok) resolve();
      else reject(new Error(e.data.error ?? "Couldn't save the pages."));
    };
    worker.postMessage({ type: "precache" }, [channel.port2]);
  });
  return "done";
}

const USER_COLLECTIONS = ["uploads", "reviewEvents", "reviewSchedule", "history", "episodes", "podcastTopics", "podcastNew", "chapterProgress", "featureRequests"];
const USER_DOCS: [string, string][] = [
  ["state", "priorities"],
  ["state", "player"],
  ["state", "reader"],
];

/** Read all your data once, so Firestore's cache on this device has it. Returns how many documents. */
async function warmData() {
  const counts = await Promise.all([
    ...USER_COLLECTIONS.map((name) => getDocs(userCollection(name)).then((s) => s.size)),
    ...USER_DOCS.map(([a, b]) => getDoc(userDoc(a, b)).then(() => 1)),
  ]);
  return counts.reduce((a, b) => a + b, 0);
}

async function keepFiles(signal: AbortSignal, progress: (detail: string) => void) {
  const snap = await getDocs(userCollection("uploads"));
  const files = snap.docs.map((d) => normaliseResource(d.id, d.data() as StoredUpload)).filter(hasStoredFile);
  const wanted = new Set(files.map((f) => uploadKey(f.storagePath)));
  for (const stale of (await listCachedFiles("/offline-files/uploads/")).filter((k) => !wanted.has(k))) await deleteCachedFile(stale);
  let done = 0;
  let failed = 0;
  for (const f of files) {
    signal.throwIfAborted();
    progress(`${done} of ${files.length}`);
    await keepUploadOffline(f).catch(() => failed++);
    done++;
  }
  return `${files.length - failed} of ${files.length}${failed ? ` (${failed} couldn't be downloaded)` : ""}`;
}

async function keepGuidelines(signal: AbortSignal, progress: (detail: string) => void) {
  const ids = await listGuidelinePdfIds();
  const wanted = new Set(ids);
  for (const stale of (await cachedGuidelineIds()).filter((id) => !wanted.has(id))) await deleteCachedFile(guidelineKey(stale));
  let done = 0;
  let failed = 0;
  for (const id of ids) {
    signal.throwIfAborted();
    progress(`${done} of ${ids.length}`);
    await keepGuidelineOffline(id).catch(() => failed++);
    done++;
  }
  return `${ids.length - failed} of ${ids.length} PDFs${failed ? ` (${failed} couldn't be downloaded)` : ""}`;
}

async function keepIndex(progress: (detail: string) => void) {
  const [status, remote] = await Promise.all([indexStatus(), remoteIndex()]);
  if (status.installed && status.version?.generation === remote.generation) return `up to date (${mb(remote.size)})`;
  await downloadIndex(remote, (received, total) => progress(`${mb(received)} of ${mb(total ?? remote.size)}`));
  return `downloaded (${mb(remote.size)})`;
}

async function keepTextbooks(signal: AbortSignal, progress: (detail: string) => void) {
  const results: string[] = [];
  for (const book of TEXTBOOKS) {
    signal.throwIfAborted();
    const size = await offlineCopySize(book);
    if (size !== null) {
      results.push(`${book.shortTitle} ✓`);
      continue;
    }
    await downloadForOffline(book, (received, total) => progress(`${book.shortTitle}: ${mb(received)}${total ? ` of ${mb(total)}` : ""}`), signal);
    results.push(`${book.shortTitle} ✓`);
  }
  return results.join(", ");
}

/**
 * Download everything that isn't on this device yet. canReadBooks: include the textbooks, search
 * index and guideline PDFs. Runs once at a time; a second call while it runs does nothing.
 */
export async function syncEverything({ canReadBooks }: { canReadBooks: boolean }) {
  if (state.running) return;
  abort = new AbortController();
  const signal = abort.signal;
  set({ running: true, error: null, steps: Object.fromEntries(STEPS.map((s) => [s.id, { status: "waiting", detail: "" }])) });
  await navigator.storage?.persist?.().catch(() => false);

  const run = async (id: StepId, fn: (progress: (detail: string) => void) => Promise<string>) => {
    if (signal.aborted) return;
    setStep(id, "running");
    try {
      const detail = await fn((d) => setStep(id, "running", d));
      setStep(id, detail === "skipped" ? "skipped" : "done", detail === "skipped" ? "" : detail);
    } catch (err) {
      setStep(id, signal.aborted ? "waiting" : "error", signal.aborted ? "" : message(err));
    }
  };

  await run("pages", async () => {
    const r = await savePages();
    return r === "skipped" ? "skipped" : "all tabs";
  });
  await run("data", async () => `${await warmData()} items`);
  await run("topics", async () => `${await saveTopicResources()} topics`);
  await run("files", (p) => keepFiles(signal, p));
  if (canReadBooks) {
    await run("guidelines", (p) => keepGuidelines(signal, p));
    await run("index", (p) => keepIndex(p));
    await run("textbooks", (p) => keepTextbooks(signal, p));
  } else {
    for (const id of ["guidelines", "index", "textbooks"] as const) setStep(id, "skipped", "not shared with your account");
  }

  const failed = Object.values(state.steps).some((s) => s?.status === "error");
  if (!signal.aborted && !failed) {
    const now = new Date().toISOString();
    localStorage.setItem(LAST_SYNC_KEY, now);
    set({ lastSync: now });
  }
  set({ running: false, error: signal.aborted ? "Stopped." : failed ? "Some downloads failed. They're tried again next time." : null });
  abort = null;
}

export function stopSync() {
  abort?.abort();
}

/** Delete everything downloaded to this device (the app's pages stay, so it still opens). */
export async function removeEverything() {
  stopSync();
  await Promise.all([
    ...TEXTBOOKS.map((b) => removeOfflineCopy(b)),
    removeIndex().catch(() => undefined),
    clearCachedFiles(),
    clearCachedJson(),
    removeAllEpisodes(),
  ]);
  localStorage.removeItem(LAST_SYNC_KEY);
  set({ steps: {}, lastSync: null, error: null });
}
