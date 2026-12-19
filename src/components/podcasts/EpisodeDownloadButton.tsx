"use client";

import { formatSize } from "@/components/textbooks/OfflineBook";
import { cancelEpisodeDownload, downloadEpisode, removeEpisode, useOfflineEpisodes } from "@/lib/offline/podcasts";
import type { EpisodeRef } from "@/lib/playlist/types";

/** "⤓ Download" for one podcast episode: keeps it on this device to play offline. */
export function EpisodeDownloadButton({ episode }: { episode: EpisodeRef }) {
  const { state } = useOfflineEpisodes();
  const s = state(episode.id);
  const small =
    "rounded border border-zinc-300 px-1.5 py-0.5 text-zinc-700 hover:border-teal-600 hover:bg-teal-50 hover:text-teal-800 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-teal-950 dark:hover:text-teal-200";

  switch (s.kind) {
    case "none":
    case "error":
      return (
        <>
          <button
            type="button"
            onClick={() => void downloadEpisode(episode).catch(() => undefined)}
            title="Keep this episode on this device, to play it offline"
            className={small}
          >
            ⤓ Download
          </button>
          {s.kind === "error" && <span className="text-rose-600" title={s.message}>download failed</span>}
        </>
      );
    case "downloading":
      return (
        <span className="text-zinc-500">
          Downloading {s.total ? `${Math.floor((s.received / s.total) * 100)}%` : formatSize(s.received)}{" "}
          <button type="button" onClick={() => cancelEpisodeDownload(episode.id)} className="hover:underline">
            cancel
          </button>
        </span>
      );
    case "saved":
      return (
        <span className="text-teal-700 dark:text-teal-300" title={s.saved.auto ? "Downloaded automatically for your playlist" : undefined}>
          ✓ Downloaded ({formatSize(s.saved.size)}){" "}
          <button type="button" onClick={() => void removeEpisode(episode.id)} className="text-zinc-500 hover:text-rose-600 hover:underline" title="Delete it from this device">
            remove
          </button>
        </span>
      );
  }
}
