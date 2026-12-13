"use client";

import { useEffect, useRef, useState } from "react";
import { downloadForOffline, offlineCopySize, remoteBookSize, removeOfflineCopy } from "@/lib/textbook-storage";
import { findTextbook } from "@/lib/textbooks";

export function formatSize(bytes: number) {
  return bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
}

type State =
  | { kind: "checking" }
  | { kind: "online"; remoteSize: number | null }
  | { kind: "downloading"; received: number; total: number | null }
  | { kind: "saved"; size: number }
  | { kind: "error"; message: string };

/**
 * "Download for offline" for one book: keeps the whole PDF on this device (Cache API), shows how
 * big the copy is, and removes it again. The reader opens the device copy when there is one.
 */
export function OfflineBook({ slug }: { slug: string }) {
  const book = findTextbook(slug);
  const [state, setState] = useState<State>({ kind: "checking" });
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!book) return;
    let live = true;
    (async () => {
      const size = await offlineCopySize(book);
      if (!live) return;
      if (size !== null) return setState({ kind: "saved", size });
      setState({ kind: "online", remoteSize: null });
      const remote = await remoteBookSize(book).catch(() => null);
      if (live) setState((s) => (s.kind === "online" ? { kind: "online", remoteSize: remote } : s));
    })().catch((err: unknown) => live && setState({ kind: "error", message: err instanceof Error ? err.message : String(err) }));
    return () => {
      live = false;
      abort.current?.abort();
    };
  }, [book]);

  if (!book) return null;

  const download = async () => {
    const controller = new AbortController();
    abort.current = controller;
    setState({ kind: "downloading", received: 0, total: null });
    let last = 0;
    try {
      const size = await downloadForOffline(
        book,
        (received, total) => {
          // Don't re-render for every chunk.
          if (received - last > 2 * 1024 ** 2 || received === total) {
            last = received;
            setState({ kind: "downloading", received, total });
          }
        },
        controller.signal,
      );
      setState({ kind: "saved", size });
    } catch (err) {
      if (controller.signal.aborted) {
        await removeOfflineCopy(book);
        setState({ kind: "online", remoteSize: null });
      } else {
        setState({ kind: "error", message: err instanceof Error ? err.message : String(err) });
      }
    }
  };

  const remove = async () => {
    await removeOfflineCopy(book);
    setState({ kind: "online", remoteSize: null });
  };

  const button =
    "rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800";

  switch (state.kind) {
    case "checking":
      return null;
    case "online":
      return (
        <button type="button" onClick={() => void download()} className={button} title="Keep the whole book on this device to read it offline">
          ⤓ Download for offline{state.remoteSize ? ` (${formatSize(state.remoteSize)})` : ""}
        </button>
      );
    case "downloading":
      return (
        <span className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          Downloading {formatSize(state.received)}
          {state.total ? ` of ${formatSize(state.total)} (${Math.floor((state.received / state.total) * 100)}%)` : "…"}
          <button type="button" onClick={() => abort.current?.abort()} className="text-zinc-500 hover:underline">
            Cancel
          </button>
        </span>
      );
    case "saved":
      return (
        <span className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          ✓ On this device ({formatSize(state.size)})
          <button
            type="button"
            onClick={() => void remove()}
            className="text-zinc-500 hover:text-rose-600 hover:underline"
            title="Delete the copy on this device; the book still streams when you're online"
          >
            Remove
          </button>
        </span>
      );
    case "error":
      return <span className="text-sm text-rose-600">{state.message}</span>;
  }
}
