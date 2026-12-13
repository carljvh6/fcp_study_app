"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { logHistoryEvent, updateListenPosition } from "@/lib/history/client";
import type { EpisodeRef, PlayerSnapshot, PlaylistAction, PlaylistItem } from "@/lib/playlist/types";
import { audioSrc } from "@/lib/podcasts/types";

type PlayerState = {
  current: EpisodeRef | null;
  playing: boolean;
  /** Play an episode. source says where you pressed play, for your history. */
  play: (episode: EpisodeRef, source?: string) => void;
  toggle: () => void;
  playlist: PlaylistItem[];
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

// Before data/playlist.sqlite, the player kept its state in localStorage. Moved over once, then removed.
const OLD_POSITION_KEY = "podcast-positions";
const OLD_LAST_KEY = "podcast-last-episode";
const OLD_RATE_KEY = "podcast-rate";
const AUTO_NEXT_KEY = "podcast-auto-next";
const RATES = [1, 1.25, 1.5, 1.75, 2];
/** How often to save your position while listening. */
const SAVE_EVERY_SECONDS = 10;

export function formatTime(seconds: number) {
  if (!Number.isFinite(seconds)) return "--:--";
  const s = Math.floor(seconds % 60).toString().padStart(2, "0");
  const m = Math.floor((seconds / 60) % 60);
  const h = Math.floor(seconds / 3600);
  return h ? `${h}:${m.toString().padStart(2, "0")}:${s}` : `${m}:${s}`;
}

function post(url: string, body: unknown, keepalive = false) {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    keepalive,
  });
}

/** Moves the player's old localStorage state into data/playlist.sqlite. */
async function migrateLocalStorage(snapshot: PlayerSnapshot): Promise<{ last: EpisodeRef | null; rate: number | null }> {
  let last: EpisodeRef | null = null;
  let rate: number | null = null;
  try {
    const positions = localStorage.getItem(OLD_POSITION_KEY);
    if (positions) await post("/api/player", { importPositions: JSON.parse(positions) });
    const oldLast = localStorage.getItem(OLD_LAST_KEY);
    if (oldLast && !snapshot.last) last = { showName: "", ...JSON.parse(oldLast) } as EpisodeRef;
    const oldRate = Number(localStorage.getItem(OLD_RATE_KEY));
    if (RATES.includes(oldRate) && oldRate !== snapshot.rate) {
      rate = oldRate;
      await post("/api/player", { rate });
    }
  } catch {
    /* ignore bad saved state */
  }
  for (const key of [OLD_POSITION_KEY, OLD_LAST_KEY, OLD_RATE_KEY]) localStorage.removeItem(key);
  return { last, rate };
}

/**
 * Holds the podcast player in the root layout, so playback carries on while you move between
 * tabs. Your playlist, where you stopped in each episode, the last episode and your speed are saved
 * in data/playlist.sqlite, and each listen goes into your history.
 */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [current, setCurrent] = useState<EpisodeRef | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(NaN);
  const [rate, setRate] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [playlist, setPlaylist] = useState<PlaylistItem[]>([]);
  const [autoNext, setAutoNextState] = useState(true);
  const autoplay = useRef(false);
  /** Where to start the episode that's loading: a number, or a lookup of its saved position. */
  const startAt = useRef<number | Promise<number>>(0);
  const lastSaved = useRef(0);
  /** History row of the current listen, if it's been logged. */
  const listenId = useRef<number | null>(null);
  const playSource = useRef<string | undefined>(undefined);

  // Bring back the last episode (paused, where you stopped), the playlist and your speed.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await fetch("/api/player");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const snapshot = (await res.json()) as PlayerSnapshot;
        const migrated = await migrateLocalStorage(snapshot);
        if (!live) return;
        setPlaylist(snapshot.playlist);
        setRate(migrated.rate ?? (RATES.includes(snapshot.rate) ? snapshot.rate : 1));
        if (snapshot.last) {
          startAt.current = snapshot.last.positionSeconds;
          setCurrent(snapshot.last.episode);
        } else if (migrated.last) {
          startAt.current = fetchPosition(migrated.last.id);
          setCurrent(migrated.last);
        }
      } catch (err) {
        console.warn("Couldn't load the player's saved state:", err);
      }
      if (live) setAutoNextState(localStorage.getItem(AUTO_NEXT_KEY) !== "0");
    })();
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate, current]);

  const saveProgress = useCallback(
    (seconds: number, finished = false, keepalive = false) => {
      if (!current) return;
      const audio = audioRef.current;
      const durationSeconds = audio && Number.isFinite(audio.duration) ? audio.duration : null;
      lastSaved.current = seconds;
      void post("/api/player", { progress: { episode: current, positionSeconds: seconds, durationSeconds, finished } }, keepalive).catch(
        () => {},
      );
      if (listenId.current && listenId.current > 0) updateListenPosition(listenId.current, seconds);
    },
    [current],
  );

  // Save your place if the tab is closed or reloaded mid-episode.
  useEffect(() => {
    const onHide = () => {
      const audio = audioRef.current;
      if (audio && current && audio.currentTime > 0) saveProgress(audio.currentTime, false, true);
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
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
      startAt.current = fetchPosition(episode.id);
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

  const playlistAction = useCallback(async (action: PlaylistAction) => {
    const res = await post("/api/playlist", action);
    const body = (await res.json()) as { playlist?: PlaylistItem[]; error?: string };
    if (!res.ok || !body.playlist) throw new Error(body.error ?? "Couldn't update the playlist.");
    setPlaylist(body.playlist);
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
    if (playlist.some((p) => p.id === current.id)) await playlistAction({ action: "remove", episodeId: current.id }).catch(() => {});
    if (autoNext && next) play(next, "playlist");
  };

  const skip = (delta: number) => {
    const audio = audioRef.current;
    if (audio) audio.currentTime = Math.max(0, Math.min(audio.duration || Infinity, audio.currentTime + delta));
  };

  const value: PlayerState = {
    current,
    playing,
    play,
    toggle,
    playlist,
    inPlaylist: new Set(playlist.map((p) => p.id)),
    addToPlaylist: (episode, at) => playlistAction({ action: "add", episode, at }),
    removeFromPlaylist: (episodeId) => playlistAction({ action: "remove", episodeId }),
    moveInPlaylist: (episodeId, to) => playlistAction({ action: "move", episodeId, to }),
    clearPlaylist: () => playlistAction({ action: "clear" }),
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
                <Link href="/playlist" className="hover:underline">
                  Playlist ({playlist.length})
                </Link>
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
                  void post("/api/player", { rate: r }).catch(() => {});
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
                aria-label="Close player"
                title="Close player"
                onClick={() => {
                  const audio = audioRef.current;
                  if (audio && audio.currentTime > 0) saveProgress(audio.currentTime);
                  audio?.pause();
                  setCurrent(null);
                  void post("/api/player", { close: true }).catch(() => {});
                }}
                className="rounded px-1.5 py-0.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                ✕
              </button>
            </div>
          </div>
          <audio
            ref={audioRef}
            key={current.id}
            src={audioSrc(current)}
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
                listenId.current = -1; // logging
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

async function fetchPosition(episodeId: string): Promise<number> {
  try {
    const res = await fetch(`/api/player?position=${encodeURIComponent(episodeId)}`);
    return res.ok ? ((await res.json()) as { positionSeconds: number }).positionSeconds : 0;
  } catch {
    return 0;
  }
}
