"use client";

import { useEffect, useState } from "react";
import { formatSize } from "@/components/textbooks/OfflineBook";
import { cancelDownload, downloadIndex, indexStatus, remoteIndex, removeIndex, type RemoteIndex } from "@/lib/device-search/client";

type State =
  | { kind: "checking" }
  | { kind: "missing"; remote: RemoteIndex | null }
  | { kind: "downloading"; received: number; total: number | null }
  | { kind: "saved"; size: number | null; update: RemoteIndex | null }
  | { kind: "error"; message: string };

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Tells other parts of the page (the search box) that the index was added or removed. */
export const INDEX_CHANGED = "textbook-search-index-changed";

/**
 * "Download search index": the one-time download that lets the search box work on this device
 * (and offline). Shows its size, progress, an update when the index in the bucket was rebuilt,
 * and a Remove button.
 */
export function SearchIndexDownload() {
  const [state, setState] = useState<State>({ kind: "checking" });

  useEffect(() => {
    let live = true;
    (async () => {
      const status = await indexStatus();
      if (!live) return;
      setState(status.installed ? { kind: "saved", size: status.size, update: null } : { kind: "missing", remote: null });
      if (!navigator.onLine) return;
      const remote = await remoteIndex().catch((err: unknown) => (status.installed ? null : Promise.reject(err)));
      if (!live || !remote) return;
      setState((s) => {
        if (s.kind === "missing") return { kind: "missing", remote };
        // A rebuilt index in the bucket has a new generation.
        if (s.kind === "saved" && status.version?.generation !== remote.generation) return { ...s, update: remote };
        return s;
      });
    })().catch((err: unknown) => live && setState({ kind: "error", message: message(err) }));
    return () => {
      live = false;
    };
  }, []);

  const download = async (known: RemoteIndex | null) => {
    setState({ kind: "downloading", received: 0, total: known?.size ?? null });
    try {
      const remote = known ?? (await remoteIndex());
      let last = 0;
      const status = await downloadIndex(remote, (received, total) => {
        if (received - last > 2 * 1024 ** 2 || received === total) {
          last = received;
          setState({ kind: "downloading", received, total: total ?? remote.size });
        }
      });
      setState({ kind: "saved", size: status.size, update: null });
      window.dispatchEvent(new Event(INDEX_CHANGED));
    } catch (err) {
      setState((s) => (s.kind === "missing" ? s : { kind: "error", message: message(err) }));
    }
  };

  const cancel = async () => {
    setState({ kind: "missing", remote: null });
    await cancelDownload().catch(() => undefined);
  };

  const remove = async () => {
    await removeIndex();
    setState({ kind: "missing", remote: null });
    window.dispatchEvent(new Event(INDEX_CHANGED));
  };

  const button =
    "rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800";
  const link = "text-zinc-500 hover:underline";

  switch (state.kind) {
    case "checking":
      return null;
    case "missing":
      return (
        <button type="button" onClick={() => void download(state.remote)} className={button} title="Lets the search box find pages in both books on this device, also offline">
          ⤓ Download search index{state.remote ? ` (${formatSize(state.remote.size)})` : ""}
        </button>
      );
    case "downloading":
      return (
        <span className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          Search index {formatSize(state.received)}
          {state.total ? ` of ${formatSize(state.total)} (${Math.floor((state.received / state.total) * 100)}%)` : "…"}
          <button type="button" onClick={() => void cancel()} className={link}>
            Cancel
          </button>
        </span>
      );
    case "saved":
      return (
        <span className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          ✓ Search index{state.size ? ` (${formatSize(state.size)})` : ""}
          {state.update && (
            <button type="button" onClick={() => void download(state.update)} className={link} title="The index in Firebase Storage was rebuilt">
              Update
            </button>
          )}
          <button type="button" onClick={() => void remove()} className="text-zinc-500 hover:text-rose-600 hover:underline" title="Delete the search index from this device">
            Remove
          </button>
        </span>
      );
    case "error":
      return <span className="text-sm text-rose-600">{state.message}</span>;
  }
}
