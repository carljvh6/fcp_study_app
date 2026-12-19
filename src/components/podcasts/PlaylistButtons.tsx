"use client";

import { useState } from "react";
import type { EpisodeRef } from "@/lib/playlist/types";
import { EpisodeDownloadButton } from "./EpisodeDownloadButton";
import { usePlayer } from "./PlayerProvider";

/**
 * "Playlist: start / end" buttons for an episode (✓ when it's already in the playlist), and its
 * Download button.
 */
export function PlaylistButtons({ episode, className = "" }: { episode: EpisodeRef; className?: string }) {
  const { inPlaylist, addToPlaylist } = usePlayer();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const listed = inPlaylist.has(episode.id);

  const add = async (at: "start" | "end") => {
    setBusy(true);
    setError(false);
    try {
      await addToPlaylist(episode, at);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className={`inline-flex flex-wrap items-center gap-1 text-xs ${className}`}>
      <span className={listed ? "font-medium text-teal-700 dark:text-teal-300" : "text-zinc-500"}>
        {listed ? "In playlist ✓ move to" : "Playlist:"}
      </span>
      {(["start", "end"] as const).map((at) => (
        <button
          key={at}
          type="button"
          disabled={busy}
          onClick={() => void add(at)}
          title={`${listed ? "Move" : "Add"} to the ${at === "start" ? "start (plays next)" : "end"} of your playlist`}
          className="rounded border border-zinc-300 px-1.5 py-0.5 text-zinc-700 hover:border-teal-600 hover:bg-teal-50 hover:text-teal-800 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-teal-950 dark:hover:text-teal-200"
        >
          {at === "start" ? "⤒ start" : "⤓ end"}
        </button>
      ))}
      {error && <span className="text-rose-600">couldn&apos;t save</span>}
      <EpisodeDownloadButton episode={episode} />
    </span>
  );
}
