"use client";

import { useMemo, useState } from "react";
import { useNewEpisodes } from "@/lib/podcasts/new-episodes";
import { episodeMatcher } from "@/lib/podcasts/same-episode";
import { setEpisodeTopics, useEpisodeTopicTags } from "@/lib/podcasts/topic-tags";
import type { PodcastEpisode, PodcastShow } from "@/lib/podcasts/types";
import type { EpisodeRef } from "@/lib/playlist/types";
import type { UploadTopic } from "@/lib/uploads/types";
import { inputClass, TopicPicker } from "@/components/uploads/shared";
import { usePlayer } from "./PlayerProvider";
import { PlaylistButtons } from "./PlaylistButtons";
import { RefreshEpisodes } from "./RefreshEpisodes";

const PAGE = 100;
/** Tag filter value for the episodes you've given topics yourself. */
const MINE = "__mine";

export function PodcastBrowser({
  shows,
  episodes: indexed,
  topics,
}: {
  shows: PodcastShow[];
  episodes: PodcastEpisode[];
  /** Every syllabus topic, for tagging episodes yourself. */
  topics: UploadTopic[];
}) {
  const { current, playing, play, toggle } = usePlayer();
  const [query, setQuery] = useState("");
  const [show, setShow] = useState("all");
  const [tag, setTag] = useState("all");
  const [limit, setLimit] = useState(PAGE);
  const [editing, setEditing] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const { data: myTags } = useEpisodeTopicTags();
  const { data: found, error: foundError } = useNewEpisodes();
  // The index, plus what the Refresh button found since. The index wins once it has an episode.
  const { episodes, added } = useMemo(() => {
    const isIndexed = new Map(shows.map((s) => [s.slug, episodeMatcher(indexed.filter((e) => e.show === s.slug))]));
    const extra = (found?.episodes ?? []).filter((e) => !isIndexed.get(e.show)?.(e));
    return {
      episodes: [...extra, ...indexed],
      added: new Set(extra.filter((e) => e.addedAt === found?.latestAddedAt).map((e) => e.id)),
    };
  }, [shows, indexed, found]);
  const mine = (id: string) => myTags?.get(id) ?? [];

  const saveTopics = (episode: EpisodeRef, chosen: UploadTopic[]) => {
    setSaveError(null);
    setEpisodeTopics(episode, chosen).catch((err: unknown) =>
      setSaveError(err instanceof Error ? err.message : "Couldn't save the topics."),
    );
  };

  const showName = useMemo(() => new Map(shows.map((s) => [s.slug, s.name])), [shows]);
  const showArtwork = useMemo(
    () =>
      new Map(
        // Shows without an Artwork line in the index get theirs looked up in the feed by the server.
        shows.map((s) => [s.slug, s.artworkUrl || `/api/podcasts/artwork?show=${encodeURIComponent(s.slug)}`]),
      ),
    [shows],
  );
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
            (tag === "all" || (tag === MINE ? (myTags?.get(e.id)?.length ?? 0) > 0 : e.tags.includes(tag))) &&
            (!q ||
              e.title.toLowerCase().includes(q) ||
              e.tags.some((t) => t.toLowerCase().includes(q)) ||
              (myTags?.get(e.id) ?? []).some((t) => t.name.toLowerCase().includes(q))),
        )
        .sort((a, b) => b.date.localeCompare(a.date)),
    [episodes, show, tag, q, myTags],
  );

  const reset = () => setLimit(PAGE);
  const selectClass =
    "rounded-md border border-zinc-300 bg-white px-2 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

  return (
    <div className="space-y-4">
      <RefreshEpisodes checkedAt={found?.checkedAt ?? null} />
      {foundError && <p className="text-sm text-red-600">Couldn&apos;t load the episodes added by Refresh: {foundError}</p>}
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
          <option value={MINE}>Tagged by you ({myTags?.size ?? 0})</option>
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
      {saveError && <p className="text-sm text-red-600">{saveError}</p>}

      <ul className="divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
        {filtered.slice(0, limit).map((e) => {
          const isCurrent = current?.id === e.id;
          const episode = { id: e.id, show: e.show, title: e.title, link: e.link, date: e.date, showName: showName.get(e.show) ?? e.show };
          return (
            <li key={e.id} className={`flex items-start gap-3 px-4 py-3 ${isCurrent ? "bg-teal-50 dark:bg-teal-950/40" : ""}`}>
              <ShowArtwork src={showArtwork.get(e.show)} />
              <button
                type="button"
                onClick={() => (isCurrent ? toggle() : play(episode, "podcasts"))}
                aria-label={isCurrent && playing ? `Pause ${e.title}` : `Play ${e.title}`}
                className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-teal-600 text-xs text-teal-700 hover:bg-teal-600 hover:text-white dark:text-teal-300"
              >
                {isCurrent && playing ? "❚❚" : "▶"}
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">
                  {added.has(e.id) && (
                    <span className="mr-2 rounded-full bg-teal-600 px-2 py-0.5 text-[11px] font-medium text-white">New</span>
                  )}
                  {e.title}
                </p>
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
                  {mine(e.id).map((t) => (
                    <span
                      key={t.id}
                      title={`${t.chapter} · tagged by you`}
                      className="rounded-full bg-teal-50 px-2 py-0.5 text-teal-900 dark:bg-teal-950 dark:text-teal-200"
                    >
                      {t.name}
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={() => setEditing(editing === e.id ? null : e.id)}
                    aria-expanded={editing === e.id}
                    className="rounded-full border border-dashed border-teal-500 px-2 py-0.5 text-teal-700 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-950"
                  >
                    {editing === e.id ? "Done" : mine(e.id).length ? "Edit topics" : "＋ Topic"}
                  </button>
                </p>
                {editing === e.id && (
                  <div className="mt-2 max-w-xl">
                    <TopicPicker
                      topics={topics}
                      chosen={mine(e.id)}
                      onChange={(chosen) => saveTopics(episode, chosen)}
                      inputClass={inputClass}
                    />
                  </div>
                )}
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

/** The show's cover art, shown from the podcast host. Hidden when the show has none or it fails to load. */
function ShowArtwork({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <div aria-hidden className="h-12 w-12 shrink-0 rounded-md bg-zinc-100 dark:bg-zinc-800" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the podcast's own cover art, hotlinked from its feed, not copied
    <img
      src={src}
      alt=""
      width={48}
      height={48}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-12 w-12 shrink-0 rounded-md bg-zinc-100 object-cover dark:bg-zinc-800"
    />
  );
}
