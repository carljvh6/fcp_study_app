"use client";

import { doc, onSnapshot, runTransaction } from "firebase/firestore";
import { authFetch } from "@/lib/firebase/auth-fetch";
import { getDb, userCollection } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import { episodeMatcher } from "./same-episode";
import type { NewEpisode, ShowRefresh } from "./types";

/**
 * Episodes the Refresh button found that aren't in the index (docs/podcast_topics.md) yet.
 *
 *   users/{uid}/podcastNew/{showSlug}   { checkedAt, episodes: StoredEpisode[] }
 *
 * One doc per show. Episodes stay after they drop out of the show's feed. Once the index is
 * rebuilt and has them, the Podcasts tab and the topic boxes show the index's entry instead.
 */
export type StoredEpisode = NewEpisode & { addedAt: string };
type Stored = { checkedAt: string; episodes: StoredEpisode[] };

export type FoundEpisodes = {
  episodes: StoredEpisode[];
  /** When a show's feed was last read. */
  checkedAt: string | null;
  /** addedAt of the most recently found episodes, to mark them as new. */
  latestAddedAt: string | null;
};

const latest = (times: string[]) => times.reduce<string | null>((max, t) => (max && max > t ? max : t), null);

export function useNewEpisodes() {
  return useLive<FoundEpisodes>(
    (next, fail) =>
      onSnapshot(
        userCollection("podcastNew"),
        (snap) => {
          const docs = snap.docs.map((d) => d.data() as Stored);
          const episodes = docs.flatMap((d) => d.episodes);
          next({
            episodes,
            checkedAt: latest(docs.map((d) => d.checkedAt)),
            latestAddedAt: latest(episodes.map((e) => e.addedAt)),
          });
        },
        fail,
      ),
    [],
  );
}

export type RefreshResult = {
  added: { name: string; count: number }[];
  failed: string[];
};

/** Ask the server for each show's new episodes, and save the ones you don't have yet. */
export async function refreshEpisodes(): Promise<RefreshResult> {
  const res = await authFetch("/api/podcasts/refresh", { method: "POST" });
  const body = (await res.json().catch(() => null)) as { shows?: ShowRefresh[]; error?: string } | null;
  if (!res.ok || !body?.shows) throw new Error(body?.error ?? "Couldn't check for new episodes. Try again.");

  const now = new Date().toISOString();
  const collection = userCollection("podcastNew");
  const result: RefreshResult = { added: [], failed: [] };
  await Promise.all(
    body.shows.map(async (show) => {
      if ("error" in show) {
        result.failed.push(show.name);
        return;
      }
      const ref = doc(collection, show.show);
      // A transaction, so refreshing on two devices at once can't lose or repeat episodes.
      const count = await runTransaction(getDb(), async (tx) => {
        const saved = ((await tx.get(ref)).data() as Stored | undefined)?.episodes ?? [];
        const have = episodeMatcher(saved);
        const added = show.episodes.filter((e) => !have(e)).map((e): StoredEpisode => ({ ...e, addedAt: now }));
        tx.set(ref, { checkedAt: now, episodes: [...added, ...saved] } satisfies Stored);
        return added.length;
      });
      if (count) result.added.push({ name: show.name, count });
    }),
  );
  return result;
}
