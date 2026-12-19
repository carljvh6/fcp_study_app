"use client";

/**
 * Files kept on this device for offline use, in the Cache API: guideline PDFs and your own files
 * (photos, PDFs, voice notes). Textbooks, the search index and podcast episodes have their own
 * stores (src/lib/textbook-storage.ts, src/lib/device-search/, ./podcasts.ts).
 */

const CACHE = "offline-files-v1";

const available = () => typeof caches !== "undefined";

export const guidelineKey = (id: string) => `/offline-files/guidelines/${encodeURIComponent(id)}.pdf`;
export const uploadKey = (storagePath: string) => `/offline-files/uploads/${encodeURIComponent(storagePath)}`;

export async function getCachedFile(key: string): Promise<Blob | null> {
  if (!available()) return null;
  const res = await (await caches.open(CACHE)).match(key);
  return res ? res.blob() : null;
}

export async function putCachedFile(key: string, blob: Blob) {
  if (!available()) return;
  await (await caches.open(CACHE)).put(
    key,
    new Response(blob, { headers: { "Content-Type": blob.type || "application/octet-stream", "Content-Length": String(blob.size) } }),
  );
}

export async function deleteCachedFile(key: string) {
  if (available()) await (await caches.open(CACHE)).delete(key);
}

/** The keys (paths) of the files kept here whose key starts with prefix. */
export async function listCachedFiles(prefix: string): Promise<string[]> {
  if (!available()) return [];
  const keys = await (await caches.open(CACHE)).keys();
  return keys.map((r) => new URL(r.url).pathname).filter((p) => p.startsWith(prefix));
}

/** Guideline ids with a PDF on this device. */
export async function cachedGuidelineIds(): Promise<string[]> {
  return (await listCachedFiles("/offline-files/guidelines/")).map((p) =>
    decodeURIComponent(p.slice("/offline-files/guidelines/".length).replace(/\.pdf$/, "")),
  );
}

export async function clearCachedFiles() {
  if (available()) await caches.delete(CACHE);
}

// ---- Small JSON documents (the topic boxes' data) ----

const DATA_CACHE = "offline-data-v1";

export async function putCachedJson(key: string, value: unknown) {
  if (!available()) return;
  await (await caches.open(DATA_CACHE)).put(key, new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } }));
}

export async function getCachedJson<T>(key: string): Promise<T | null> {
  if (!available()) return null;
  const res = await (await caches.open(DATA_CACHE)).match(key);
  return res ? ((await res.json()) as T) : null;
}

export async function clearCachedJson() {
  if (available()) await caches.delete(DATA_CACHE);
}
