"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { clearHistory, deleteHistoryEvent, HISTORY_LIMIT, useHistory } from "@/lib/history/client";
import { formatTime, usePlayer } from "@/components/podcasts/PlayerProvider";
import { PlaylistButtons } from "@/components/podcasts/PlaylistButtons";
import { TopicResourcesDialog, type SelectedEntry } from "@/components/topics/TopicResourcesDialog";
import type { HistoryEvent, HistoryKind } from "@/lib/history/types";
import type { EpisodeRef } from "@/lib/playlist/types";
import type { GroupKind } from "@/lib/syllabus/types";

const KIND_FOR_CATEGORY: Record<string, GroupKind> = {
  presentation: "presentations",
  must_know: "must-know",
  must_recognise: "must-recognise",
  procedure: "procedures",
  interpretation: "interpretation",
  topic: "other",
};

const KINDS: { kind: HistoryKind; label: string; icon: string }[] = [
  { kind: "topic", label: "Topics", icon: "◆" },
  { kind: "textbook", label: "Textbooks", icon: "📖" },
  { kind: "podcast", label: "Podcasts", icon: "🎧" },
];

function localDay(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function dayLabel(day: string) {
  const today = localDay(new Date().toISOString());
  const yesterday = localDay(new Date(Date.now() - 86400000).toISOString());
  const date = new Date(`${day}T00:00:00`).toLocaleDateString("en-ZA", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return day === today ? `Today · ${date}` : day === yesterday ? `Yesterday · ${date}` : date;
}

function clock(iso: string) {
  return new Date(iso).toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" });
}

function episodeOf(e: HistoryEvent): EpisodeRef | null {
  if (!e.episodeId || !e.show || !e.episodeTitle || !e.episodeLink) return null;
  return {
    id: e.episodeId,
    show: e.show,
    showName: e.showName ?? e.show,
    title: e.episodeTitle,
    link: e.episodeLink,
    date: e.episodeDate ?? "",
  };
}

function searchText(e: HistoryEvent) {
  return [e.topicName, e.chapter, e.bookTitle, e.bookChapter, e.episodeTitle, e.showName]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/** The History tab, with your history from Firestore, kept up to date. */
export function HistoryLive({ slugForSection }: { slugForSection: Record<string, string> }) {
  const { data: events, error } = useHistory();
  if (error) return <p className="text-sm text-rose-600">Couldn&apos;t load your history: {error}</p>;
  if (!events) return <p className="text-sm text-zinc-500">Loading…</p>;
  return <HistoryList events={events} slugForSection={slugForSection} />;
}

/** The History tab: everything you did, by day, with filters and a way back to each thing. */
export function HistoryList({
  events,
  slugForSection,
}: {
  events: HistoryEvent[];
  slugForSection: Record<string, string>;
}) {
  const { current, playing, play, toggle } = usePlayer();
  const [kinds, setKinds] = useState<Set<HistoryKind>>(new Set(["topic", "textbook", "podcast"]));
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<(SelectedEntry & { id: number }) | null>(null);
  const nextId = useRef(0);
  const [pending, startTransition] = useTransition();

  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () => events.filter((e) => kinds.has(e.kind) && (!q || searchText(e).includes(q))),
    [events, kinds, q],
  );
  const days = useMemo(() => {
    const groups = new Map<string, HistoryEvent[]>();
    for (const e of filtered) {
      const day = localDay(e.occurredAt);
      groups.set(day, [...(groups.get(day) ?? []), e]);
    }
    return [...groups.entries()];
  }, [filtered]);

  // Most-opened topics, for a quick view of where your time goes.
  const topTopics = useMemo(() => {
    const counts = new Map<number, { event: HistoryEvent; n: number }>();
    for (const e of events) {
      if (e.kind !== "topic" || e.topicId == null) continue;
      const c = counts.get(e.topicId);
      counts.set(e.topicId, { event: c?.event ?? e, n: (c?.n ?? 0) + 1 });
    }
    return [...counts.values()].sort((a, b) => b.n - a.n).slice(0, 8);
  }, [events]);

  const counts = Object.fromEntries(KINDS.map(({ kind }) => [kind, events.filter((e) => e.kind === kind).length]));

  const openTopic = (e: HistoryEvent) => {
    if (!e.topicName || !e.syllabusSection) return;
    setSelected({
      name: e.topicName,
      section: e.syllabusSection,
      kind: e.category ? KIND_FOR_CATEGORY[e.category] : undefined,
      syllabusTopic: slugForSection[e.syllabusSection] ?? "",
      inList: false,
      id: ++nextId.current,
    });
  };

  const remove = (id: string) => startTransition(() => deleteHistoryEvent(id));

  const clearAll = () => {
    if (!confirm(`Delete all ${events.length} entries of your history? This can't be undone.`)) return;
    startTransition(async () => {
      await clearHistory();
    });
  };

  if (events.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-zinc-300 p-8 text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
        Nothing here yet. Open a topic&apos;s box, go to a textbook page or play a podcast, and it&apos;ll show up here.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-3">
        {KINDS.map(({ kind, label, icon }) => (
          <div key={kind} className="rounded-lg border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              {icon} {label}
            </div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{counts[kind]}</div>
          </div>
        ))}
      </div>

      {topTopics.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Most opened topics</h2>
          <div className="flex flex-wrap gap-2">
            {topTopics.map(({ event, n }) => (
              <button
                key={event.topicId}
                type="button"
                onClick={() => openTopic(event)}
                className="rounded-full border border-zinc-300 bg-white px-3 py-1 text-sm hover:border-teal-600 hover:text-teal-700 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:text-teal-300"
              >
                {event.topicName} <span className="text-xs text-zinc-500">×{n}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="sticky top-[86px] z-[5] -mx-2 flex flex-wrap items-center gap-2 bg-zinc-50/95 px-2 py-2 backdrop-blur dark:bg-zinc-950/95">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search your history"
          aria-label="Search your history"
          className="min-w-0 flex-1 basis-48 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        {KINDS.map(({ kind, label }) => (
          <label key={kind} className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={kinds.has(kind)}
              onChange={(e) =>
                setKinds((prev) => {
                  const next = new Set(prev);
                  if (e.target.checked) next.add(kind);
                  else next.delete(kind);
                  return next;
                })
              }
              className="accent-teal-600"
            />
            {label}
          </label>
        ))}
        <button
          type="button"
          onClick={clearAll}
          disabled={pending}
          className="ml-auto rounded-md px-2 py-1 text-xs text-zinc-500 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950 dark:hover:text-rose-300"
        >
          Clear history
        </button>
      </div>

      {days.length === 0 && <p className="text-sm text-zinc-500">Nothing matches.</p>}
      {days.map(([day, dayEvents]) => (
        <section key={day}>
          <h2 className="mb-2 text-sm font-semibold">{dayLabel(day)}</h2>
          <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {dayEvents.map((e) => (
              <li key={e.id} className="group flex items-start gap-3 px-4 py-2.5 text-sm">
                <span className="w-12 shrink-0 pt-0.5 text-xs tabular-nums text-zinc-500">{clock(e.occurredAt)}</span>
                <span className="w-5 shrink-0 pt-0.5 text-center" aria-hidden>
                  {KINDS.find((k) => k.kind === e.kind)?.icon}
                </span>
                <div className="min-w-0 flex-1">
                  {e.kind === "topic" && (
                    <>
                      <button
                        type="button"
                        onClick={() => openTopic(e)}
                        className="text-left font-medium hover:text-teal-700 hover:underline dark:hover:text-teal-300"
                      >
                        {e.topicName}
                      </button>
                      <div className="text-xs text-zinc-500">
                        Opened topic · {e.chapter}
                        {e.source && ` · from ${e.source}`}
                      </div>
                    </>
                  )}
                  {e.kind === "textbook" && (
                    <>
                      <Link
                        href={`/textbooks?book=${e.bookSlug}${e.pdfPage ? `&page=${e.pdfPage}` : ""}&from=history`}
                        className="font-medium hover:text-teal-700 hover:underline dark:hover:text-teal-300"
                      >
                        {e.bookChapter ?? e.bookTitle}
                      </Link>
                      <div className="text-xs text-zinc-500">
                        {e.bookChapter ? `${e.bookTitle} · ` : "Opened book · "}
                        {e.pdfPage ? `PDF page ${e.pdfPage}` : "first page"}
                        {e.source && ` · from ${e.source}`}
                      </div>
                    </>
                  )}
                  {e.kind === "podcast" && (
                    <PodcastRow
                      event={e}
                      isCurrent={current?.id === e.episodeId}
                      playing={playing}
                      onPlay={(episode) => (current?.id === episode.id ? toggle() : play(episode, "history"))}
                    />
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => remove(e.id)}
                  disabled={pending}
                  title="Delete from history"
                  aria-label="Delete from history"
                  className="invisible text-zinc-400 hover:text-rose-600 group-hover:visible"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {events.length >= HISTORY_LIMIT && (
        <p className="text-xs text-zinc-500">Showing your latest {HISTORY_LIMIT} entries.</p>
      )}

      {selected && (
        <TopicResourcesDialog
          key={selected.id}
          entry={selected}
          source="history"
          onClose={() => {
            setSelected((s) => (s?.id === selected.id ? null : s));
          }}
          onResult={() => {}}
        />
      )}
    </div>
  );
}

function PodcastRow({
  event: e,
  isCurrent,
  playing,
  onPlay,
}: {
  event: HistoryEvent;
  isCurrent: boolean;
  playing: boolean;
  onPlay: (episode: EpisodeRef) => void;
}) {
  const episode = episodeOf(e);
  const listened =
    e.startSeconds != null && e.endSeconds != null && e.endSeconds > e.startSeconds
      ? `${formatTime(e.startSeconds)} → ${formatTime(e.endSeconds)}`
      : null;
  return (
    <div className="flex items-start gap-2">
      {episode && (
        <button
          type="button"
          onClick={() => onPlay(episode)}
          aria-label={isCurrent && playing ? "Pause" : "Play"}
          className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-600 text-[10px] text-white hover:bg-teal-700"
        >
          {isCurrent && playing ? "❚❚" : "▶"}
        </button>
      )}
      <div className="min-w-0">
        <a href={e.episodeLink ?? undefined} target="_blank" rel="noreferrer" className="font-medium hover:underline">
          {e.episodeTitle}
        </a>
        <div className="text-xs text-zinc-500">
          Listened · {e.showName}
          {listened && ` · ${listened}`}
          {e.source && ` · from ${e.source}`}
        </div>
        {episode && <PlaylistButtons episode={episode} className="mt-1" />}
      </div>
    </div>
  );
}
