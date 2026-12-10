"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { audioSrc, type PodcastEpisode } from "@/lib/podcasts/types";

type NowPlaying = Pick<PodcastEpisode, "id" | "show" | "title" | "link" | "date"> & { showName: string };

type PlayerState = {
  current: NowPlaying | null;
  playing: boolean;
  play: (episode: NowPlaying) => void;
  toggle: () => void;
};

const PlayerContext = createContext<PlayerState | null>(null);

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used inside PlayerProvider");
  return ctx;
}

const POSITION_KEY = "podcast-positions";
const LAST_KEY = "podcast-last-episode";
const RATE_KEY = "podcast-rate";
const RATES = [1, 1.25, 1.5, 1.75, 2];

function readPositions(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(POSITION_KEY) ?? "{}");
  } catch {
    return {};
  }
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds)) return "--:--";
  const s = Math.floor(seconds % 60).toString().padStart(2, "0");
  const m = Math.floor((seconds / 60) % 60);
  const h = Math.floor(seconds / 3600);
  return h ? `${h}:${m.toString().padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/**
 * Holds the podcast player in the root layout, so playback carries on while you move between
 * tabs. Remembers where you stopped in each episode, and your playback speed, in localStorage.
 */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [current, setCurrent] = useState<NowPlaying | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(NaN);
  const [rate, setRate] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const autoplay = useRef(false);

  // Restore the last episode (paused) and speed after a reload.
  useEffect(() => {
    try {
      const last = localStorage.getItem(LAST_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off restore from localStorage
      if (last) setCurrent(JSON.parse(last));
      const savedRate = Number(localStorage.getItem(RATE_KEY));
      if (RATES.includes(savedRate)) setRate(savedRate);
    } catch {
      /* ignore bad saved state */
    }
  }, []);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate, current]);

  const play = useCallback((episode: NowPlaying) => {
    setError(null);
    if (current?.id === episode.id) {
      void audioRef.current?.play();
      return;
    }
    autoplay.current = true;
    setCurrent(episode);
    setTime(0);
    setDuration(NaN);
    localStorage.setItem(LAST_KEY, JSON.stringify(episode));
  }, [current?.id]);

  const toggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play();
    else audio.pause();
  }, []);

  const savePosition = (seconds: number) => {
    if (!current) return;
    const positions = readPositions();
    positions[current.id] = seconds;
    localStorage.setItem(POSITION_KEY, JSON.stringify(positions));
  };

  const skip = (delta: number) => {
    const audio = audioRef.current;
    if (audio) audio.currentTime = Math.max(0, Math.min(audio.duration || Infinity, audio.currentTime + delta));
  };

  return (
    <PlayerContext.Provider value={{ current, playing, play, toggle }}>
      {children}
      {current && (
        <div data-player-bar className="sticky bottom-0 z-20 border-t border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
            <div className="min-w-0 flex-1 basis-64">
              <p className="truncate text-sm font-medium" title={current.title}>
                {current.title}
              </p>
              <p className="truncate text-xs text-zinc-500">
                {current.showName} · {current.date} ·{" "}
                <a href={current.link} target="_blank" rel="noreferrer" className="hover:underline">
                  Show notes ↗
                </a>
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
                  localStorage.setItem(RATE_KEY, String(r));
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
                  audioRef.current?.pause();
                  setCurrent(null);
                  localStorage.removeItem(LAST_KEY);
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
            onLoadedMetadata={(e) => {
              const audio = e.currentTarget;
              setDuration(audio.duration);
              audio.playbackRate = rate;
              const saved = readPositions()[current.id];
              if (saved && saved < audio.duration - 5) audio.currentTime = saved;
              if (autoplay.current) {
                autoplay.current = false;
                audio.play().catch(() => setPlaying(false));
              }
            }}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              setTime(t);
              if (Math.floor(t) % 5 === 0) savePosition(t);
            }}
            onPlay={() => setPlaying(true)}
            onPause={(e) => {
              setPlaying(false);
              savePosition(e.currentTarget.currentTime);
            }}
            onEnded={() => {
              setPlaying(false);
              savePosition(0);
            }}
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
