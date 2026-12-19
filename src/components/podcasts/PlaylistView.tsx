"use client";

import Link from "next/link";
import { useState } from "react";
import { setOfflineSettings, useOfflineSettings } from "@/lib/offline/settings";
import { EpisodeDownloadButton } from "./EpisodeDownloadButton";
import { formatTime, usePlayer } from "./PlayerProvider";

/** The Playlist tab: the queue, with what's playing now, reordering and removing. */
export function PlaylistView() {
  const {
    current,
    playing,
    play,
    toggle,
    time,
    duration,
    playlist,
    removeFromPlaylist,
    moveInPlaylist,
    clearPlaylist,
    autoNext,
    setAutoNext,
  } = usePlayer();
  const offline = useOfflineSettings();
  const [error, setError] = useState<string | null>(null);

  const run = (fn: () => Promise<void>) => {
    setError(null);
    fn().catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  };

  const iconButton =
    "rounded px-1.5 py-0.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-zinc-800 dark:hover:text-zinc-100";

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
          {current ? (playing ? "Now playing" : "Last listened to") : "Nothing playing"}
        </h2>
        {current ? (
          <div className="mt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={toggle}
              aria-label={playing ? "Pause" : "Play"}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white hover:bg-teal-700"
            >
              {playing ? "❚❚" : "▶"}
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{current.title}</p>
              <p className="text-xs text-zinc-500">
                {current.showName} · {current.date} · at {formatTime(time)}
                {Number.isFinite(duration) && ` of ${formatTime(duration)}`}
              </p>
              {Number.isFinite(duration) && duration > 0 && (
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  <div className="h-full bg-teal-600" style={{ width: `${(time / duration) * 100}%` }} />
                </div>
              )}
            </div>
          </div>
        ) : (
          <p className="mt-1 text-sm text-zinc-500">
            Play something from the playlist below or the <Link href="/podcasts" className="text-teal-700 hover:underline dark:text-teal-300">Podcasts tab</Link>.
          </p>
        )}
      </section>

      <section>
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <h2 className="flex-1 text-lg font-semibold">
            Up next <span className="text-sm font-normal text-zinc-500">({playlist.length})</span>
          </h2>
          <label className="flex items-center gap-1.5 text-sm text-zinc-600 dark:text-zinc-400">
            <input type="checkbox" checked={autoNext} onChange={(e) => setAutoNext(e.target.checked)} className="accent-teal-600" />
            Play the next one automatically
          </label>
          <label
            className="flex items-center gap-1.5 text-sm text-zinc-600 dark:text-zinc-400"
            title="Downloads every episode in the playlist to this device while it's on Wi-Fi, and removes them again once they leave the playlist (finished or removed). Episodes you downloaded yourself stay."
          >
            <input
              type="checkbox"
              checked={offline.playlistOnWifi}
              onChange={(e) => setOfflineSettings({ playlistOnWifi: e.target.checked })}
              className="accent-teal-600"
            />
            Download on Wi‑Fi
          </label>
          {playlist.length > 0 && (
            <button
              type="button"
              onClick={() => confirm("Remove every episode from the playlist?") && run(clearPlaylist)}
              className="rounded-md px-2 py-1 text-xs text-zinc-500 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950 dark:hover:text-rose-300"
            >
              Clear playlist
            </button>
          )}
        </div>
        {error && <p className="mb-2 text-sm text-rose-600">{error}</p>}
        {playlist.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-300 p-8 text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
            Your playlist is empty. Use <strong className="font-medium">⤒ start</strong> or{" "}
            <strong className="font-medium">⤓ end</strong> next to an episode on the{" "}
            <Link href="/podcasts" className="text-teal-700 hover:underline dark:text-teal-300">Podcasts tab</Link> or in a
            topic&apos;s box to add it.
          </div>
        ) : (
          <ol className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {playlist.map((item, i) => {
              const isCurrent = current?.id === item.id;
              const progress =
                isCurrent && Number.isFinite(duration) && duration > 0
                  ? time / duration
                  : item.positionSeconds && item.durationSeconds
                    ? item.positionSeconds / item.durationSeconds
                    : 0;
              const position = isCurrent ? time : item.positionSeconds ?? 0;
              return (
                <li key={item.id} className={`flex items-center gap-3 px-4 py-2.5 text-sm ${isCurrent ? "bg-teal-50 dark:bg-teal-950/40" : ""}`}>
                  <span className="w-5 text-right text-xs tabular-nums text-zinc-400">{i + 1}</span>
                  <button
                    type="button"
                    onClick={() => (isCurrent ? toggle() : play(item, "playlist"))}
                    aria-label={isCurrent && playing ? `Pause ${item.title}` : `Play ${item.title}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-teal-600 text-xs text-teal-700 hover:bg-teal-600 hover:text-white dark:text-teal-300"
                  >
                    {isCurrent && playing ? "❚❚" : "▶"}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium" title={item.title}>
                      {item.title}
                    </p>
                    <p className="text-xs text-zinc-500">
                      {item.showName} · {item.date}
                      {position > 0 && ` · stopped at ${formatTime(position)}`}
                      {" · "}
                      <a href={item.link} target="_blank" rel="noreferrer" className="hover:underline">
                        Show notes ↗
                      </a>
                    </p>
                    <p className="mt-0.5 text-xs">
                      <EpisodeDownloadButton episode={item} />
                    </p>
                    {progress > 0 && (
                      <div className="mt-1 h-1 w-40 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                        <div className="h-full bg-teal-600" style={{ width: `${Math.min(100, progress * 100)}%` }} />
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center text-sm">
                    <button type="button" className={iconButton} disabled={i === 0} onClick={() => run(() => moveInPlaylist(item.id, "start"))} title="Move to the start" aria-label="Move to the start">
                      ⤒
                    </button>
                    <button type="button" className={iconButton} disabled={i === 0} onClick={() => run(() => moveInPlaylist(item.id, "up"))} title="Move up" aria-label="Move up">
                      ↑
                    </button>
                    <button type="button" className={iconButton} disabled={i === playlist.length - 1} onClick={() => run(() => moveInPlaylist(item.id, "down"))} title="Move down" aria-label="Move down">
                      ↓
                    </button>
                    <button type="button" className={iconButton} disabled={i === playlist.length - 1} onClick={() => run(() => moveInPlaylist(item.id, "end"))} title="Move to the end" aria-label="Move to the end">
                      ⤓
                    </button>
                    <button type="button" className={`${iconButton} hover:!text-rose-600`} onClick={() => run(() => removeFromPlaylist(item.id))} title="Remove from playlist" aria-label="Remove from playlist">
                      ✕
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
