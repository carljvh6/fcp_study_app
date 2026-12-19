"use client";

import { useSyncExternalStore } from "react";
import { authFetch } from "@/lib/firebase/auth-fetch";
import type { EpisodeRef } from "@/lib/playlist/types";
import { audioLookupUrl } from "@/lib/podcasts/types";

/**
 * Podcast episodes downloaded to this device (Cache API), so they play offline and without mobile
 * data. The audio comes straight from the podcast host when it allows that (CORS), else through
 * the app's server (/api/podcasts/audio/file). Each download is streamed into the cache, so a long
 * episode never sits in memory.
 *
 * What's downloaded is listed in localStorage (with the episode's details, its size, and whether
 * it was downloaded automatically for the playlist: those are removed again once the episode
 * leaves the playlist; ones you downloaded yourself stay until you remove them).
 */

const CACHE = "podcasts-v1";
const LIST_KEY = "offline-podcasts";
const key = (episodeId: string) => `/offline-podcasts/${encodeURIComponent(episodeId)}`;

export type SavedEpisode = { episode: EpisodeRef; size: number; savedAt: string; auto: boolean };
export type EpisodeDownload =
  | { kind: "none" }
  | { kind: "downloading"; received: number; total: number | null; auto: boolean }
  | { kind: "saved"; saved: SavedEpisode }
  | { kind: "error"; message: string };

// ---- A small store: the saved list and the downloads in progress, shared by every button ----

const listeners = new Set<() => void>();
const active = new Map<string, { state: EpisodeDownload & { kind: "downloading" }; abort: AbortController }>();
const errors = new Map<string, string>();
let savedCache: { raw: string | null; value: Record<string, SavedEpisode> } | null = null;
let snapshot: { version: number } = { version: 0 };

function emit() {
  snapshot = { version: snapshot.version + 1 };
  for (const l of listeners) l();
}

export function savedEpisodes(): Record<string, SavedEpisode> {
  if (typeof localStorage === "undefined") return {};
  const raw = localStorage.getItem(LIST_KEY);
  if (savedCache?.raw === raw) return savedCache.value;
  let value: Record<string, SavedEpisode> = {};
  try {
    value = JSON.parse(raw ?? "{}") as Record<string, SavedEpisode>;
  } catch {}
  savedCache = { raw, value };
  return value;
}

function writeSaved(change: (list: Record<string, SavedEpisode>) => void) {
  const list = { ...savedEpisodes() };
  change(list);
  localStorage.setItem(LIST_KEY, JSON.stringify(list));
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === LIST_KEY && emit();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function episodeDownloadState(episodeId: string): EpisodeDownload {
  const running = active.get(episodeId);
  if (running) return running.state;
  const saved = savedEpisodes()[episodeId];
  if (saved) return { kind: "saved", saved };
  const error = errors.get(episodeId);
  return error ? { kind: "error", message: error } : { kind: "none" };
}

/** Re-renders when any download starts, progresses, finishes or is removed. */
export function useOfflineEpisodes() {
  useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => snapshot,
  );
  return { saved: savedEpisodes(), state: episodeDownloadState, downloading: active.size };
}

// ---- Downloading ----

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The episode's audio as a streamed response: from the podcast host if it lets the browser, else via the server. */
async function fetchAudio(episode: EpisodeRef, signal: AbortSignal): Promise<Response> {
  const lookup = await authFetch(audioLookupUrl(episode), { signal });
  const body = (await lookup.json()) as { url?: string; error?: string };
  if (!lookup.ok || !body.url) throw new Error(body.error ?? `HTTP ${lookup.status}`);
  try {
    const direct = await fetch(body.url, { mode: "cors", credentials: "omit", signal });
    if (direct.ok && direct.body) return direct;
  } catch (err) {
    if (signal.aborted) throw err;
    // Blocked by CORS (a TypeError) or the host failed: try the server.
  }
  const params = new URLSearchParams({ show: episode.show, link: episode.link });
  const proxied = await authFetch(`/api/podcasts/audio/file?${params}`, { signal });
  if (!proxied.ok || !proxied.body) {
    const err = (await proxied.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `HTTP ${proxied.status}`);
  }
  return proxied;
}

/**
 * Download an episode to this device. auto: for the playlist on Wi-Fi (removed again when it
 * leaves the playlist). Already downloaded or downloading: does nothing.
 */
export async function downloadEpisode(episode: EpisodeRef, { auto = false }: { auto?: boolean } = {}): Promise<void> {
  if (typeof caches === "undefined") throw new Error("This browser can't keep files for offline use.");
  const existing = savedEpisodes()[episode.id];
  if (existing) {
    // Downloaded for the playlist, and now you asked for it yourself: keep it.
    if (!auto && existing.auto) writeSaved((list) => void (list[episode.id] = { ...existing, auto: false }));
    return;
  }
  if (active.has(episode.id)) return;
  const abort = new AbortController();
  const entry = { state: { kind: "downloading" as const, received: 0, total: null as number | null, auto }, abort };
  active.set(episode.id, entry);
  errors.delete(episode.id);
  emit();
  await navigator.storage?.persist?.().catch(() => false);
  try {
    const res = await fetchAudio(episode, abort.signal);
    const total = Number(res.headers.get("Content-Length")) || null;
    let received = 0;
    let lastEmit = 0;
    const counter = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received - lastEmit > 1024 ** 2) {
          lastEmit = received;
          entry.state = { ...entry.state, received, total };
          emit();
        }
        controller.enqueue(chunk);
      },
    });
    const type = res.headers.get("Content-Type") ?? "";
    await (await caches.open(CACHE)).put(
      key(episode.id),
      new Response(res.body!.pipeThrough(counter), { headers: { "Content-Type": type.startsWith("audio/") ? type : "audio/mpeg" } }),
    );
    if (total && received < total) {
      await (await caches.open(CACHE)).delete(key(episode.id));
      throw new Error("The download stopped early.");
    }
    active.delete(episode.id);
    writeSaved((list) => void (list[episode.id] = { episode, size: received, savedAt: new Date().toISOString(), auto }));
  } catch (err) {
    active.delete(episode.id);
    if (!abort.signal.aborted) errors.set(episode.id, message(err));
    emit();
    if (!abort.signal.aborted) throw err;
  }
}

export function cancelEpisodeDownload(episodeId: string) {
  active.get(episodeId)?.abort.abort();
}

export async function removeEpisode(episodeId: string) {
  cancelEpisodeDownload(episodeId);
  errors.delete(episodeId);
  if (typeof caches !== "undefined") await (await caches.open(CACHE)).delete(key(episodeId));
  writeSaved((list) => void delete list[episodeId]);
}

export async function removeAllEpisodes() {
  for (const { abort } of active.values()) abort.abort();
  if (typeof caches !== "undefined") await caches.delete(CACHE);
  localStorage.removeItem(LIST_KEY);
  errors.clear();
  emit();
}

/** The downloaded audio, for the player; null if it isn't on this device. */
export async function offlineEpisodeAudio(episodeId: string): Promise<Blob | null> {
  if (typeof caches === "undefined" || !savedEpisodes()[episodeId]) return null;
  const res = await (await caches.open(CACHE)).match(key(episodeId));
  return res ? res.blob() : null;
}
