"use client";

import { useMemo, useState } from "react";
import type { PodcastEpisode, PodcastShow } from "@/lib/podcasts/types";
import { usePlayer } from "./PlayerProvider";
import { PlaylistButtons } from "./PlaylistButtons";

const PAGE = 100;

export function PodcastBrowser({
  shows,
  episodes,
}: {
  shows: PodcastShow[];
  episodes: PodcastEpisode[];
}) {
  const { current, playing, play, toggle } = usePlayer();
  const [query, setQuery] = useState("");
  const [show, setShow] = useState("all");
  const [tag, setTag] = useState("all");
  const [limit, setLimit] = useState(PAGE);

  const showName = useMemo(() => new Map(shows.map((s) => [s.slug, s.name])), [shows]);
  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of episodes) for (const t of e.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [episodes]);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      episodes
        .filter(
          (e) =>
            (show === "all" || e.show === show) &&
            (tag === "all" || e.tags.includes(tag)) &&
            (!q || e.title.toLowerCase().includes(q) || e.tags.some((t) => t.toLowerCase().includes(q))),
        )
        .sort((a, b) => b.date.localeCompare(a.date)),
    [episodes, show, tag, q],
  );

  const reset = () => setLimit(PAGE);
  const selectClass =
    "rounded-md border border-zinc-300 bg-white px-2 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            reset();
          }}
          placeholder="Search episodes, e.g. hyponatremia"
          aria-label="Search episodes"
          className="min-w-0 flex-1 basis-64 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <select
          value={show}
          onChange={(e) => {
            setShow(e.target.value);
            reset();
          }}
          aria-label="Podcast"
          className={selectClass}
        >
          <option value="all">All podcasts ({episodes.length})</option>
          {shows.map((s) => (
            <option key={s.slug} value={s.slug}>
              {s.name} ({episodes.filter((e) => e.show === s.slug).length})
            </option>
          ))}
        </select>
        <select
          value={tag}
          onChange={(e) => {
            setTag(e.target.value);
            reset();
          }}
          aria-label="Topic"
          className={selectClass}
        >
          <option value="all">All topics</option>
          {tagCounts.map(([t, n]) => (
            <option key={t} value={t}>
              {t} ({n})
            </option>
          ))}
        </select>
      </div>

      <p className="text-xs text-zinc-500">
        {filtered.length} episode{filtered.length === 1 ? "" : "s"}
      </p>

      <ul className="divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
        {filtered.slice(0, limit).map((e) => {
          const isCurrent = current?.id === e.id;
          const episode = { id: e.id, show: e.show, title: e.title, link: e.link, date: e.date, showName: showName.get(e.show) ?? e.show };
          return (
            <li key={e.id} className={`flex items-start gap-3 px-4 py-3 ${isCurrent ? "bg-teal-50 dark:bg-teal-950/40" : ""}`}>
              <button
                type="button"
                onClick={() => (isCurrent ? toggle() : play(episode, "podcasts"))}
                aria-label={isCurrent && playing ? `Pause ${e.title}` : `Play ${e.title}`}
                className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-teal-600 text-xs text-teal-700 hover:bg-teal-600 hover:text-white dark:text-teal-300"
              >
                {isCurrent && playing ? "❚❚" : "▶"}
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{e.title}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
                  <span>{showName.get(e.show)}</span>
                  <span>·</span>
                  <span className="tabular-nums">{e.date}</span>
                  <span>·</span>
                  <a href={e.link} target="_blank" rel="noreferrer" className="hover:underline">
                    Show notes ↗
                  </a>
                  {e.tags.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setTag(t);
                        reset();
                      }}
                      className="rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300"
                    >
                      {t}
                    </button>
                  ))}
                </p>
                <PlaylistButtons episode={episode} className="mt-1.5" />
              </div>
            </li>
          );
        })}
      </ul>

      {filtered.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((l) => l + PAGE)}
          className="w-full rounded-md border border-zinc-300 bg-white py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
        >
          Show more ({filtered.length - limit} left)
        </button>
      )}
    </div>
  );
}
