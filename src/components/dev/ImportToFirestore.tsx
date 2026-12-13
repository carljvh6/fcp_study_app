"use client";

import { getCountFromServer, getDoc, getDocFromServer, writeBatch, type DocumentReference } from "firebase/firestore";
import { useEffect, useState } from "react";
import type { LocalData } from "@/lib/dev-import/types";
import { getDb, userCollection, userDoc, withoutUndefined } from "@/lib/firebase/firestore";
import { episodeKey, type StoredPlaylistEntry } from "@/lib/playlist/client";
import type { PriorityTopic } from "@/lib/priorities/types";
import { startUpload } from "@/lib/uploads/client";

type Counts = {
  reviewEvents: number;
  reviewSchedule: number;
  priorities: number;
  history: number;
  episodes: number;
  playlist: number;
  uploads: number;
};

const LABELS: Record<keyof Counts, string> = {
  reviewEvents: "Reviews",
  reviewSchedule: "Planned reviews",
  priorities: "Review list items",
  history: "History entries",
  episodes: "Episodes with a saved position",
  playlist: "Playlist episodes",
  uploads: "Uploaded resources (files to Storage)",
};

function localCounts(local: LocalData): Counts {
  return {
    reviewEvents: local.reviewEvents.length,
    reviewSchedule: local.reviewSchedule.length,
    priorities: local.priorities.length,
    history: local.history.length,
    episodes: local.episodes.length,
    playlist: local.playlist.length,
    uploads: local.uploads.length,
  };
}

/** What's in your Firestore account now, counted on the server (not the offline cache). */
async function firestoreCounts(): Promise<Counts> {
  const count = async (name: string) => (await getCountFromServer(userCollection(name))).data().count;
  const [reviewEvents, reviewSchedule, history, episodes, priorities, player, uploads] = await Promise.all([
    count("reviewEvents"),
    count("reviewSchedule"),
    count("history"),
    count("episodes"),
    getDoc(userDoc("state", "priorities")),
    getDoc(userDoc("state", "player")),
    count("uploads"),
  ]);
  return {
    uploads,
    reviewEvents,
    reviewSchedule,
    history,
    episodes,
    priorities: (priorities.data()?.items as unknown[] | undefined)?.length ?? 0,
    playlist: (player.data()?.playlist as unknown[] | undefined)?.length ?? 0,
  };
}

/** Keep what's already in Firestore, in its order, and add the local items it doesn't have yet. */
function union<T extends { id: string }>(existing: T[], local: T[]) {
  const have = new Set(existing.map((i) => i.id));
  return [...existing, ...local.filter((i) => !have.has(i.id))];
}

/** Writes in batches of up to 500 (Firestore's limit), waiting for each to reach the server. */
async function writeAll(writes: { ref: DocumentReference; data: Record<string, unknown>; merge?: boolean }[], progress: (done: number) => void) {
  for (let i = 0; i < writes.length; i += 500) {
    const batch = writeBatch(getDb());
    for (const w of writes.slice(i, i + 500)) batch.set(w.ref, withoutUndefined(w.data), { merge: w.merge ?? false });
    await batch.commit();
    progress(Math.min(writes.length, i + 500));
  }
}

async function importAll(local: LocalData, progress: (message: string) => void) {
  // The review list and the player are single documents: merge with what's there.
  const [prioritiesSnap, playerSnap] = await Promise.all([
    getDoc(userDoc("state", "priorities")),
    getDoc(userDoc("state", "player")),
  ]);
  const existingItems = (prioritiesSnap.data()?.items as PriorityTopic[] | undefined) ?? [];
  const player = playerSnap.data() ?? {};
  const existingPlaylist = (player.playlist as StoredPlaylistEntry[] | undefined) ?? [];
  const now = new Date().toISOString();

  const writes: { ref: DocumentReference; data: Record<string, unknown>; merge?: boolean }[] = [
    ...local.reviewEvents.map(({ docId, ...e }) => ({ ref: userDoc("reviewEvents", docId), data: e })),
    ...local.reviewSchedule.map(({ topicId, ...s }) => ({ ref: userDoc("reviewSchedule", String(topicId)), data: s })),
    ...local.history.map(({ docId, ...h }) => ({ ref: userDoc("history", docId), data: h })),
    ...local.episodes.map((e) => ({ ref: userDoc("episodes", episodeKey(e.id)), data: e, merge: true })),
  ];
  if (local.priorities.length) {
    writes.push({
      ref: userDoc("state", "priorities"),
      data: { items: union(existingItems, local.priorities), updatedAt: now },
    });
  }
  if (local.playlist.length || local.player) {
    writes.push({
      ref: userDoc("state", "player"),
      data: {
        playlist: union(existingPlaylist, local.playlist),
        // Keep the account's own last episode and speed if it has them.
        lastEpisodeId: player.lastEpisodeId ?? local.player?.lastEpisodeId ?? null,
        rate: player.rate ?? local.player?.rate ?? 1,
        updatedAt: now,
      },
      merge: true,
    });
  }
  await writeAll(writes, (done) => progress(`Wrote ${done} of ${writes.length} documents…`));

  // Uploads: each file goes to Storage, then its details to Firestore, with a fixed id per old
  // row. One that's already in Firestore is skipped, so running this again adds no copies.
  let uploaded = 0;
  for (const [i, u] of local.uploads.entries()) {
    if ((await getDocFromServer(userDoc("uploads", u.docId))).exists()) continue;
    const bytes = Uint8Array.from(atob(u.base64), (c) => c.charCodeAt(0));
    const { done } = startUpload(
      {
        file: new Blob([bytes], { type: u.contentType }),
        fileName: u.fileName,
        title: u.title,
        notes: u.notes,
        containsPii: u.containsPii,
        source: u.source,
        topics: u.topics,
        uploadId: u.docId,
        createdAt: u.createdAt,
      },
      () => {},
    );
    progress(`Uploading file ${i + 1} of ${local.uploads.length}: ${u.fileName}…`);
    await done;
    uploaded++;
  }
  return writes.length + uploaded;
}

export function ImportToFirestore({ local }: { local: LocalData }) {
  const [before, setBefore] = useState<Counts | null>(null);
  const [after, setAfter] = useState<Counts | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fromFiles = localCounts(local);

  const countError = (err: unknown) => `Couldn't count what's in Firestore: ${err instanceof Error ? err.message : String(err)}`;

  useEffect(() => {
    let live = true;
    firestoreCounts().then(
      (counts) => live && setBefore(counts),
      (err) => live && setError(countError(err)),
    );
    return () => {
      live = false;
    };
  }, []);

  const run = async () => {
    setBusy(true);
    setError(null);
    setAfter(null);
    try {
      const total = await importAll(local, setMessage);
      setMessage(`Done: wrote ${total} documents.`);
      setAfter(await firestoreCounts().catch((err) => (setError(countError(err)), null)));
    } catch (err) {
      setError(`The import stopped: ${err instanceof Error ? err.message : String(err)}. It's safe to run it again.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-zinc-500">
          <tr>
            <th className="py-1 font-medium"></th>
            <th className="py-1 font-medium">Local files</th>
            <th className="py-1 font-medium">Firestore before</th>
            <th className="py-1 font-medium">Firestore after</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {(Object.keys(LABELS) as (keyof Counts)[]).map((k) => (
            <tr key={k} className="border-t border-zinc-200 dark:border-zinc-800">
              <td className="py-1.5">{LABELS[k]}</td>
              <td>{fromFiles[k]}</td>
              <td>{before ? before[k] : "…"}</td>
              <td>{after ? after[k] : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {local.problems.length > 0 && (
        <ul className="list-disc pl-5 text-sm text-amber-700 dark:text-amber-400">
          {local.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => void run()}
        disabled={busy}
        className="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
      >
        {busy ? "Importing…" : after ? "Import again" : "Import into Firestore"}
      </button>
      {message && <p className="text-sm text-zinc-600 dark:text-zinc-400">{message}</p>}
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <p className="text-xs text-zinc-500">
        Reviews, planned reviews, history entries and episode positions from the files overwrite the same documents
        each time. The review list and playlist keep what&apos;s already in your account and add the local items that
        aren&apos;t there yet. Uploads already in your account are skipped; the others are uploaded to Storage.
      </p>
    </div>
  );
}
