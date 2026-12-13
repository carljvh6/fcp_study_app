"use client";

import { getDoc, onSnapshot, setDoc } from "firebase/firestore";
import { userCollection, userDoc } from "@/lib/firebase/firestore";
import { serialQueue, useLive } from "@/lib/firebase/useLive";
import type { EpisodeRef, PlayerSnapshot, PlaylistItem } from "./types";

/**
 * The podcast player's saved state in Firestore:
 *   users/{uid}/state/player             { playlist: [EpisodeRef + addedAt], lastEpisodeId, rate, updatedAt }
 *                                        playlist is the up-next queue, in order
 *   users/{uid}/episodes/{episodeKey}    one doc per episode you've played: the EpisodeRef fields,
 *                                        positionSeconds (where you stopped), durationSeconds,
 *                                        finishedAt, updatedAt
 * episodeKey is the episode id, URI-encoded (ids contain the episode's URL, and "/" can't be in a doc id).
 */

export type StoredPlaylistEntry = EpisodeRef & { addedAt: string };
export type StoredPlayerState = {
  playlist: StoredPlaylistEntry[];
  lastEpisodeId: string | null;
  rate: number;
  updatedAt: string;
};
export type StoredEpisode = EpisodeRef & {
  positionSeconds: number | null;
  durationSeconds: number | null;
  finishedAt: string | null;
  updatedAt: string;
};

export const episodeKey = (episodeId: string) => encodeURIComponent(episodeId);

const playerRef = () => userDoc("state", "player");
const episodeRef = (episodeId: string) => userDoc("episodes", episodeKey(episodeId));

const now = () => new Date().toISOString();
const report = (what: string) => (err: unknown) => console.warn(`Couldn't save ${what}:`, err);

const refOf = (e: EpisodeRef): EpisodeRef => ({
  id: e.id.slice(0, 500),
  show: e.show.slice(0, 100),
  showName: e.showName.slice(0, 200),
  title: e.title.slice(0, 500),
  link: e.link.slice(0, 1000),
  date: e.date.slice(0, 20),
});

/** The playlist (with where you stopped in each), the last episode and your speed, kept up to date. */
export function usePlayerData() {
  return useLive<PlayerSnapshot>((next, fail) => {
    let player: Partial<StoredPlayerState> | null = null;
    let episodes: Map<string, StoredEpisode> | null = null;
    const emit = () => {
      if (!player || !episodes) return;
      const eps = episodes;
      const playlist: PlaylistItem[] = (player.playlist ?? []).map((p) => ({
        ...refOf(p),
        addedAt: p.addedAt,
        positionSeconds: eps.get(p.id)?.positionSeconds ?? null,
        durationSeconds: eps.get(p.id)?.durationSeconds ?? null,
      }));
      const last = player.lastEpisodeId ? eps.get(player.lastEpisodeId) : undefined;
      next({
        playlist,
        rate: typeof player.rate === "number" ? player.rate : 1,
        last: last
          ? { episode: refOf(last), positionSeconds: last.positionSeconds ?? 0, durationSeconds: last.durationSeconds ?? null }
          : null,
      });
    };
    const stopPlayer = onSnapshot(
      playerRef(),
      (snap) => {
        player = (snap.data() as Partial<StoredPlayerState> | undefined) ?? {};
        emit();
      },
      fail,
    );
    const stopEpisodes = onSnapshot(
      userCollection("episodes"),
      (snap) => {
        episodes = new Map(snap.docs.map((d) => [(d.data() as StoredEpisode).id, d.data() as StoredEpisode]));
        emit();
      },
      fail,
    );
    return () => {
      stopPlayer();
      stopEpisodes();
    };
  }, []);
}

const queue = serialQueue();

/** Change the playlist: read it (the cache includes unsent changes), apply fn, write it back. */
function changePlaylist(fn: (playlist: StoredPlaylistEntry[]) => StoredPlaylistEntry[]) {
  return queue(async () => {
    const current = ((await getDoc(playerRef())).data()?.playlist as StoredPlaylistEntry[] | undefined) ?? [];
    setDoc(playerRef(), { playlist: fn(current), updatedAt: now() }, { merge: true }).catch(report("your playlist"));
  });
}

/** Add an episode to the start or end of the playlist. Already in it: it moves there. */
export function addToPlaylist(episode: EpisodeRef, at: "start" | "end") {
  return changePlaylist((list) => {
    const existing = list.find((p) => p.id === episode.id);
    const entry: StoredPlaylistEntry = { ...refOf(episode), addedAt: existing?.addedAt ?? now() };
    const rest = list.filter((p) => p.id !== episode.id);
    return at === "start" ? [entry, ...rest] : [...rest, entry];
  });
}

export function removeFromPlaylist(episodeId: string) {
  return changePlaylist((list) => list.filter((p) => p.id !== episodeId));
}

export function clearPlaylist() {
  return changePlaylist(() => []);
}

/** Move an episode one place up or down, or to the start or end. */
export function moveInPlaylist(episodeId: string, to: "up" | "down" | "start" | "end") {
  return changePlaylist((list) => {
    const from = list.findIndex((p) => p.id === episodeId);
    if (from < 0) return list;
    const next = [...list];
    const [item] = next.splice(from, 1);
    const index =
      to === "start" ? 0 : to === "end" ? next.length : to === "up" ? Math.max(0, from - 1) : Math.min(next.length, from + 1);
    next.splice(index, 0, item);
    return next;
  });
}

let lastEpisodeWritten: string | null = null;

/**
 * Save where you are in an episode, and make it the player's last episode. finished: you got to
 * the end, so the next listen starts from the beginning.
 */
export function saveProgress(episode: EpisodeRef, positionSeconds: number, durationSeconds: number | null, finished = false) {
  const update: Partial<StoredEpisode> = {
    ...refOf(episode),
    positionSeconds: finished ? 0 : Math.max(0, positionSeconds),
    updatedAt: now(),
  };
  if (durationSeconds !== null && Number.isFinite(durationSeconds)) update.durationSeconds = durationSeconds;
  if (finished) update.finishedAt = now();
  setDoc(episodeRef(episode.id), update, { merge: true }).catch(report("your place in the episode"));
  if (lastEpisodeWritten !== episode.id) {
    lastEpisodeWritten = episode.id;
    setDoc(playerRef(), { lastEpisodeId: episode.id, updatedAt: now() }, { merge: true }).catch(report("the player"));
  }
}

/** Where you stopped in an episode, or 0. */
export async function getPosition(episodeId: string): Promise<number> {
  try {
    return ((await getDoc(episodeRef(episodeId))).data()?.positionSeconds as number | null | undefined) ?? 0;
  } catch {
    return 0;
  }
}

/** The player was closed: no last episode to bring back. */
export function clearLastEpisode() {
  lastEpisodeWritten = null;
  setDoc(playerRef(), { lastEpisodeId: null, updatedAt: now() }, { merge: true }).catch(report("the player"));
}

export function setPlaybackRate(rate: number) {
  setDoc(playerRef(), { rate, updatedAt: now() }, { merge: true }).catch(report("your playback speed"));
}
