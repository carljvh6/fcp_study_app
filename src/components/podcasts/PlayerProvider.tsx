"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { logHistoryEvent, updateListenPosition } from "@/lib/history/client";
import {
  addToPlaylist,
  clearLastEpisode,
  clearPlaylist,
  getPosition,
  moveInPlaylist,
  removeFromPlaylist,
  saveProgress as saveEpisodeProgress,
  setPlaybackRate,
  usePlayerData,
} from "@/lib/playlist/client";
import type { EpisodeRef, PlaylistItem } from "@/lib/playlist/types";
import { authFetch } from "@/lib/firebase/auth-fetch";
import { audioLookupUrl } from "@/lib/podcasts/types";
import { offlineEpisodeAudio } from "@/lib/offline/podcasts";

/**
 * The current episode's audio: the copy downloaded to this device if there is one (a blob: URL),
 * else the audio file's URL, asked of the server (which checks your sign-in).
 */
function useAudioUrl(episode: EpisodeRef | null) {
  const [found, setFound] = useState<{ id: string; url: string | null; error: string | null; offline: boolean } | null>(null);
  useEffect(() => {
    if (!episode) return;
    let live = true;
    let objectUrl: string | null = null;
    (async () => {
      const local = await offlineEpisodeAudio(episode.id).catch(() => null);
      if (local) {
        objectUrl = URL.createObjectURL(local);
        return { url: objectUrl, offline: true };
      }
      const res = await authFetch(audioLookupUrl(episode));
      const body = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error ?? `HTTP ${res.status}`);
      return { url: body.url, offline: false };
    })().then(
      ({ url, offline }) => {
        if (live) setFound({ id: episode.id, url, error: null, offline });
        else if (objectUrl) URL.revokeObjectURL(objectUrl);
      },
      (err: unknown) =>
        live &&
        setFound({
          id: episode.id,
          url: null,
          error: navigator.onLine ? (err instanceof Error ? err.message : String(err)) : "You're offline and this episode isn't downloaded.",
          offline: false,
        }),
    );
    return () => {
      live = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [episode]);
  return found && episode && found.id === episode.id ? found : null;
}

type PlayerState = {
  current: EpisodeRef | null;
  playing: boolean;
  /** Play an episode. source says where you pressed play, for your history. */
  play: (episode: EpisodeRef, source?: string) => void;
  toggle: () => void;
  playlist: PlaylistItem[];
  /** The playlist has loaded (until then it's empty). */
  playlistReady: boolean;
  /** Episode ids in the playlist, for quick lookups. */
  inPlaylist: Set<string>;
  addToPlaylist: (episode: EpisodeRef, at: "start" | "end") => Promise<void>;
  removeFromPlaylist: (episodeId: string) => Promise<void>;
  moveInPlaylist: (episodeId: string, to: "up" | "down" | "start" | "end") => Promise<void>;
  clearPlaylist: () => Promise<void>;
  /** After an episode ends, play the next one in the playlist. */
  autoNext: boolean;
  setAutoNext: (value: boolean) => void;
  playNext: () => void;
  /** Position in the current episode, in seconds. */
  time: number;
  duration: number;
};

const PlayerContext = createContext<PlayerState | null>(null);

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used inside PlayerProvider");
  return ctx;
}

const AUTO_NEXT_KEY = "podcast-auto-next";
const MINIMISED_KEY = "podcast-player-minimised";
const RATES = [1, 1.25, 1.5, 1.75, 2];
/** How often to save your position while listening (each save is a Firestore write). */
const SAVE_EVERY_SECONDS = 15;

export function formatTime(seconds: number) {
  if (!Number.isFinite(seconds)) return "--:--";
  const s = Math.floor(seconds % 60).toString().padStart(2, "0");
  const m = Math.floor((seconds / 60) % 60);
  const h = Math.floor(seconds / 3600);
  return h ? `${h}:${m.toString().padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/**
 * Holds the podcast player in the root layout, so playback carries on while you move between
 * tabs. Your playlist, where you stopped in each episode, the last episode and your speed are saved
 * to Firestore (src/lib/playlist/client.ts), and each listen goes into your history.
 */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [current, setCurrent] = useState<EpisodeRef | null>(null);
  const audioFile = useAudioUrl(current);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(NaN);
  const [rate, setRate] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const { data: saved } = usePlayerData();
  const playlist = useMemo<PlaylistItem[]>(() => saved?.playlist ?? [], [saved]);
  const [autoNext, setAutoNextState] = useState(true);
  /** The player bar shrunk to one slim line (handy on a phone). Remembered on this device. */
  const [minimised, setMinimisedState] = useState(false);
  const setMinimised = (v: boolean) => {
    setMinimisedState(v);
    localStorage.setItem(MINIMISED_KEY, v ? "1" : "0");
  };
  const autoplay = useRef(false);
  /** Where to start the episode that's loading: a number, or a lookup of its saved position. */
  const startAt = useRef<number | Promise<number>>(0);
  const lastSaved = useRef(0);
  /** History entry of the current listen: its id once logged, "pending" while logging. */
  const listenId = useRef<string | null>(null);
  const playSource = useRef<string | undefined>(undefined);

  // Once your saved state has loaded: bring back the last episode (paused, where you stopped) and
  // your speed. Later changes to it (from another tab, say) only update the playlist.
  const restored = useRef(false);
  useEffect(() => {
    if (!saved || restored.current) return;
    restored.current = true;
    setRate(RATES.includes(saved.rate) ? saved.rate : 1);
    // Unless you've already started something in the meantime (the player's audio element exists).
    if (saved.last && !audioRef.current) {
      startAt.current = saved.last.positionSeconds;
      setCurrent(saved.last.episode);
    }
    setAutoNextState(localStorage.getItem(AUTO_NEXT_KEY) !== "0");
    setMinimisedState(localStorage.getItem(MINIMISED_KEY) === "1");
  }, [saved]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate, current]);

  const saveProgress = useCallback(
    (seconds: number, finished = false) => {
      if (!current) return;
      const audio = audioRef.current;
      const durationSeconds = audio && Number.isFinite(audio.duration) ? audio.duration : null;
      lastSaved.current = seconds;
      saveEpisodeProgress(current, seconds, durationSeconds, finished);
      if (listenId.current && listenId.current !== "pending") updateListenPosition(listenId.current, seconds);
    },
    [current],
  );

  // Save your place when the tab is hidden, closed or reloaded mid-episode. (Firestore keeps the
  // write in its offline cache if it can't be sent before the page goes.)
  useEffect(() => {
    const onHide = () => {
      const audio = audioRef.current;
      if (audio && current && audio.currentTime > 0 && audio.currentTime !== lastSaved.current) saveProgress(audio.currentTime);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") onHide();
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [current, saveProgress]);

  const play = useCallback(
    (episode: EpisodeRef, source?: string) => {
      setError(null);
      playSource.current = source;
      if (current?.id === episode.id) {
        void audioRef.current?.play();
        return;
      }
      // Save where you were in the episode you're leaving.
      const audio = audioRef.current;
      if (audio && current && audio.currentTime > 0 && !audio.ended) saveProgress(audio.currentTime);
      autoplay.current = true;
      listenId.current = null;
      startAt.current = getPosition(episode.id);
      setCurrent(episode);
      setTime(0);
      setDuration(NaN);
    },
    [current, saveProgress],
  );

  const toggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play();
    else audio.pause();
  }, []);

  /** The episode after the current one in the playlist, or the first if the current one isn't in it. */
  const nextInPlaylist = useCallback(() => {
    const index = current ? playlist.findIndex((p) => p.id === current.id) : -1;
    return playlist[index + 1] ?? null;
  }, [current, playlist]);

  const playNext = useCallback(() => {
    const next = nextInPlaylist();
    if (next) play(next, "playlist");
  }, [nextInPlaylist, play]);

  const onEnded = async () => {
    setPlaying(false);
    if (!current) return;
    saveProgress(audioRef.current?.duration ?? 0, true);
    const next = nextInPlaylist();
    // A finished episode leaves the playlist.
    if (playlist.some((p) => p.id === current.id)) await removeFromPlaylist(current.id).catch(() => {});
    if (autoNext && next) play(next, "playlist");
  };

  const skip = useCallback((delta: number) => {
    const audio = audioRef.current;
    if (audio) audio.currentTime = Math.max(0, Math.min(audio.duration || Infinity, audio.currentTime + delta));
  }, []);

  // Lock-screen and notification controls (Media Session API). Android's media notification only
  // has one "seek forward" button, so: seek forward = +10 s, and the "next track" button = +30 s.
  // Back is -15 s, like the player bar.
  useEffect(() => {
    if (!current || typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    ms.metadata = new MediaMetadata({
      title: current.title,
      artist: current.showName || current.show,
      album: "FCP Study podcasts",
    });
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ["play", () => void audioRef.current?.play()],
      ["pause", () => audioRef.current?.pause()],
      ["seekbackward", (d) => skip(-(d.seekOffset ?? 15))],
      ["seekforward", (d) => skip(d.seekOffset ?? 10)],
      ["nexttrack", () => skip(30)],
      [
        "seekto",
        (d) => {
          const audio = audioRef.current;
          if (audio && d.seekTime != null) audio.currentTime = d.seekTime;
        },
      ],
    ];
    for (const [action, handler] of handlers) {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // This browser doesn't support that action.
      }
    }
    return () => {
      for (const [action] of handlers) {
        try {
          ms.setActionHandler(action, null);
        } catch {}
      }
    };
  }, [current, skip]);

  // Keep the lock-screen progress bar in step with the episode.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = current ? (playing ? "playing" : "paused") : "none";
    if (!current || !Number.isFinite(duration) || duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({ duration, playbackRate: rate, position: Math.min(time, duration) });
    } catch {}
  }, [current, playing, time, duration, rate]);

  const value: PlayerState = {
    current,
    playing,
    play,
    toggle,
    playlist,
    playlistReady: !!saved,
    inPlaylist: new Set(playlist.map((p) => p.id)),
    addToPlaylist,
    removeFromPlaylist,
    moveInPlaylist,
    clearPlaylist,
    autoNext,
    setAutoNext: (v) => {
      setAutoNextState(v);
      localStorage.setItem(AUTO_NEXT_KEY, v ? "1" : "0");
    },
    playNext,
    time,
    duration,
  };
  const next = nextInPlaylist();

  return (
    <PlayerContext.Provider value={value}>
      {children}
      {current && (
        <div data-player-bar className="sticky bottom-0 z-20 border-t border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
          {minimised ? (
            <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-1.5 sm:px-6">
              <button
                type="button"
                onClick={toggle}
                aria-label={playing ? "Pause" : "Play"}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-600 text-xs text-white hover:bg-teal-700"
              >
                {playing ? "❚❚" : "▶"}
              </button>
              <button
                type="button"
                onClick={() => setMinimised(false)}
                className="min-w-0 flex-1 truncate text-left text-xs"
                title="Show the full player"
              >
                <span className="font-medium">{current.title}</span>
                <span className="text-zinc-500 tabular-nums"> · {formatTime(time)}</span>
              </button>
              <button
                type="button"
                onClick={() => setMinimised(false)}
                aria-label="Show the full player"
                title="Show the full player"
                className="shrink-0 rounded px-2 py-1 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                ▴
              </button>
            </div>
          ) : (
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
            <div className="min-w-0 flex-1 basis-64">
              <p className="truncate text-sm font-medium" title={current.title}>
                {current.title}
              </p>
              <p className="truncate text-xs text-zinc-500">
                {current.showName && `${current.showName} · `}
                {current.date} ·{" "}
                <a href={current.link} target="_blank" rel="noreferrer" className="hover:underline">
                  Show notes ↗
                </a>
                {" · "}
                <Link href="/podcasts#playlist" className="hover:underline">
                  Playlist ({playlist.length})
                </Link>
                {audioFile?.offline && <span title="Playing the copy downloaded to this device"> · ✓ Downloaded</span>}
              </p>
              {error && <p className="text-xs text-rose-600">{error}</p>}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => skip(-15)} title="Back 15 seconds" className="rounded px-2 py-1 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800">
                ↺ 15
              </button>
              <button
                type="button"
                onClick={toggle}
                aria-label={playing ? "Pause" : "Play"}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-600 text-white hover:bg-teal-700"
              >
                {playing ? "❚❚" : "▶"}
              </button>
              <button type="button" onClick={() => skip(10)} title="Forward 10 seconds" className="rounded px-2 py-1 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800">
                10 ↻
              </button>
              <button type="button" onClick={() => skip(30)} title="Forward 30 seconds" className="rounded px-2 py-1 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800">
                30 ↻
              </button>
              <button
                type="button"
                onClick={playNext}
                disabled={!next}
                title={next ? `Next in playlist: ${next.title}` : "Nothing next in the playlist"}
                aria-label="Next in playlist"
                className="rounded px-2 py-1 text-sm hover:bg-zinc-100 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-zinc-800"
              >
                ⏭
              </button>
            </div>
            <div className="flex min-w-0 flex-1 basis-64 items-center gap-2 text-xs tabular-nums text-zinc-500">
              <span>{formatTime(time)}</span>
              <input
                type="range"
                min={0}
                max={Number.isFinite(duration) ? duration : 0}
                step={1}
                value={time}
                aria-label="Seek"
                onChange={(e) => {
                  if (audioRef.current) audioRef.current.currentTime = Number(e.target.value);
                }}
                className="min-w-0 flex-1 accent-teal-600"
              />
              <span>{formatTime(duration)}</span>
              <select
                value={rate}
                aria-label="Playback speed"
                onChange={(e) => {
                  const r = Number(e.target.value);
                  setRate(r);
                  setPlaybackRate(r);
                }}
                className="rounded border border-zinc-300 bg-white px-1 py-0.5 dark:border-zinc-700 dark:bg-zinc-900"
              >
                {RATES.map((r) => (
                  <option key={r} value={r}>
                    {r}×
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label="Minimise player"
                title="Minimise player"
                onClick={() => setMinimised(true)}
                className="rounded px-1.5 py-0.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                ▾
              </button>
              <button
                type="button"
                aria-label="Close player"
                title="Close player"
                onClick={() => {
                  const audio = audioRef.current;
                  if (audio && audio.currentTime > 0) saveProgress(audio.currentTime);
                  audio?.pause();
                  setCurrent(null);
                  clearLastEpisode();
                }}
                className="rounded px-1.5 py-0.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                ✕
              </button>
            </div>
          </div>
          )}
          {audioFile?.error && (
            <p className="mx-auto max-w-6xl px-4 pb-2 text-xs text-rose-600 sm:px-6">Couldn&apos;t load this episode&apos;s audio: {audioFile.error}</p>
          )}
          <audio
            ref={audioRef}
            key={current.id}
            src={audioFile?.url ?? undefined}
            preload="metadata"
            onLoadedMetadata={async (e) => {
              const audio = e.currentTarget;
              setDuration(audio.duration);
              audio.playbackRate = rate;
              const saved = await startAt.current;
              if (saved && saved < audio.duration - 5) {
                audio.currentTime = saved;
                setTime(saved);
              }
              lastSaved.current = audio.currentTime;
              if (autoplay.current) {
                autoplay.current = false;
                audio.play().catch(() => setPlaying(false));
              }
            }}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              setTime(t);
              if (!e.currentTarget.paused && Math.abs(t - lastSaved.current) >= SAVE_EVERY_SECONDS) saveProgress(t);
            }}
            onPlay={(e) => {
              setPlaying(true);
              // The first play of this episode since it was opened is a listen in your history.
              if (listenId.current === null) {
                listenId.current = "pending";
                const audio = e.currentTarget;
                void logHistoryEvent({
                  kind: "podcast",
                  episodeId: current.id,
                  show: current.show,
                  showName: current.showName,
                  title: current.title,
                  link: current.link,
                  date: current.date,
                  positionSeconds: audio.currentTime,
                  source: playSource.current,
                }).then((id) => {
                  listenId.current = id;
                });
              }
            }}
            onPause={(e) => {
              setPlaying(false);
              if (!e.currentTarget.ended) saveProgress(e.currentTarget.currentTime);
            }}
            onEnded={() => void onEnded()}
            onError={() => {
              setPlaying(false);
              setError("Couldn't load this episode's audio. Try the show notes link.");
            }}
          />
        </div>
      )}
    </PlayerContext.Provider>
  );
}
