"use client";

import { authFetch } from "@/lib/firebase/auth-fetch";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { addSyllabusEntry } from "@/lib/priorities/client";
import type { ActionResult } from "@/lib/priorities/types";
import { usePlayer } from "@/components/podcasts/PlayerProvider";
import { PlaylistButtons } from "@/components/podcasts/PlaylistButtons";
import { useNewEpisodes } from "@/lib/podcasts/new-episodes";
import { episodeMatcher } from "@/lib/podcasts/same-episode";
import { useTaggedEpisodes } from "@/lib/podcasts/topic-tags";
import { TopicReviews } from "./TopicReviews";
import { logHistoryEvent } from "@/lib/history/client";
import { offlineTopicResources } from "@/lib/offline/topic-resources";
import { ahaHref } from "@/lib/aha/algorithms";
import type { ListPosition } from "@/lib/priorities/types";
import type { GroupKind } from "@/lib/syllabus/types";
import type { PodcastRef, TextbookRef, TopicResources } from "@/lib/resources/types";

export type SelectedEntry = {
  /** Bullet text as written in the syllabus. */
  name: string;
  /** Section heading as written in the syllabus (Topic.sourceTitle). */
  section: string;
  /** The group it's listed under. Tells apart a test listed both as a procedure and under interpretation. */
  kind?: GroupKind;
  /** Topic slug, for the review list. */
  syllabusTopic: string;
  inList: boolean;
};

const CATEGORY_LABELS: Record<string, string> = {
  presentation: "Presentation",
  must_know: "Must know",
  must_recognise: "Must recognise",
  procedure: "Procedure",
  interpretation: "Interpretation",
  topic: "Topic",
};

const PODCASTS_SHOWN = 12;

type Loaded = { key: string; data: TopicResources } | { key: string; error: string };

/**
 * A box that opens when you click a syllabus entry: its textbook chapters and mentions in
 * Harrison's and Kumar & Clark, and the podcast episodes that cover it, from the reference data in src/data/reference/.
 */
export function TopicResourcesDialog({
  entry,
  onClose,
  onResult,
  source,
}: {
  entry: SelectedEntry;
  onClose: () => void;
  onResult: (result: ActionResult) => void;
  /** Where it was opened from, for your history: topics, sidebar, reviews, history... */
  source?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // The effect can run again on a dialog that's already open (React dev re-runs effects, and
    // some browsers report it open without the modal flag). showModal() throws on an open
    // non-modal dialog, so close it first; an open modal one is left as it is.
    if (dialog.open && !dialog.matches(":modal")) dialog.close();
    if (!dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={() => {
        // A close event from the reopen above arrives after the dialog is open again: ignore it.
        if (!ref.current?.open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) ref.current?.close(); // click on the backdrop
        // Following a link in the app (e.g. "Open in reader") leaves the box behind otherwise,
        // since the topics bar that opened it stays on screen across pages.
        else if ((e.target as Element).closest('a[href^="/"]')) ref.current?.close();
      }}
      aria-labelledby="topic-resources-title"
      className="m-auto max-h-[85vh] w-[min(44rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
    >
      <TopicResourcesPanel
        entry={entry}
        onResult={onResult}
        onClose={() => ref.current?.close()}
        titleId="topic-resources-title"
        className="max-h-[85vh]"
        logAs={source ?? "topics"}
      />
    </dialog>
  );
}

// Resources per entry, shared by every box, so hovering back over a topic doesn't refetch it.
const cache = new Map<string, Promise<TopicResources>>();

function loadResources(section: string, name: string, kind?: GroupKind) {
  const key = `${section}|${kind ?? ""}|${name}`;
  let promise = cache.get(key);
  if (!promise) {
    const params = new URLSearchParams({ section, name });
    if (kind) params.set("kind", kind);
    promise = (async () => {
      // Offline: the copy kept on this device (Offline tab), if there is one.
      if (!navigator.onLine) {
        const saved = await offlineTopicResources(section, name, kind);
        if (saved) return saved;
      }
      let res: Response;
      try {
        res = await authFetch(`/api/topics/resources?${params}`);
      } catch (err) {
        const saved = await offlineTopicResources(section, name, kind);
        if (saved) return saved;
        throw err;
      }
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Could not load resources.");
      return body as TopicResources;
    })();
    promise.catch(() => cache.delete(key)); // let a failed load be retried
    cache.set(key, promise);
  }
  return promise;
}

/**
 * The contents of the resources box: title, review-list buttons, textbook references and podcast
 * episodes. Used in the click-to-open dialog and in the topics bar's hover box.
 */
export function TopicResourcesPanel({
  entry,
  onResult,
  onClose,
  titleId,
  className = "",
  logAs,
}: {
  entry: SelectedEntry;
  onResult: (result: ActionResult) => void;
  onClose: () => void;
  titleId?: string;
  className?: string;
  /** Record opening it in your history, with this source. Left out for the hover box: hovering isn't opening. */
  logAs?: string;
}) {
  const key = `${entry.section}|${entry.kind ?? ""}|${entry.name}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let live = true;
    loadResources(entry.section, entry.name, entry.kind).then(
      (data) => live && setLoaded({ key, data }),
      (err: unknown) => live && setLoaded({ key, error: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      live = false;
    };
  }, [entry.section, entry.name, entry.kind, key]);

  const current = loaded?.key === key ? loaded : null;
  const topic = current && "data" in current ? current.data : null;

  // Once per box, when we know which topic it is.
  const logged = useRef<number | null>(null);
  useEffect(() => {
    if (!logAs || !topic || logged.current === topic.id) return;
    logged.current = topic.id;
    void logHistoryEvent({
      kind: "topic",
      topicId: topic.id,
      topicName: topic.name,
      chapter: topic.chapter,
      category: topic.category,
      syllabusSection: topic.syllabusSection,
      source: logAs,
    });
  }, [logAs, topic]);

  const add = (position: ListPosition) =>
    startTransition(async () => {
      const result = await addSyllabusEntry(entry.name, entry.syllabusTopic, position);
      onResult(result);
    });

  return (
    <div className={`flex flex-col ${className}`}>
      <header className="flex items-start gap-3 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-lg font-semibold leading-snug">
            {entry.name}
          </h2>
          {current && "data" in current && (
            <p className="mt-0.5 text-sm text-zinc-500">
              {current.data.chapter} · {CATEGORY_LABELS[current.data.category] ?? current.data.category}
              {current.data.procedureLevel && ` (${current.data.procedureLevel})`}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-md px-2 py-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          ✕
        </button>
      </header>

      <div className="flex-1 space-y-6 overflow-y-auto px-5 py-4">
        <section className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-zinc-600 dark:text-zinc-400">
            {entry.inList ? "On your review list ✓" : "Review list:"}
          </span>
          {(["top", "bottom"] as const).map((position) => (
            <button
              key={position}
              type="button"
              disabled={pending}
              onClick={() => add(position)}
              className="rounded bg-teal-600 px-2 py-1 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-50"
            >
              {entry.inList ? "Move" : "Add"} to {position}
            </button>
          ))}
        </section>

        {current && "data" in current && <TopicReviews topicId={current.data.id} />}

        {!current && <p className="text-sm text-zinc-500">Loading resources…</p>}
        {current && "error" in current && (
          <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950 dark:text-rose-300">
            {current.error}
          </p>
        )}
        {current && "data" in current && (
          <>
            <TextbookSection refs={current.data.textbooks} />
            <IbccSection chapters={current.data.ibcc ?? []} />
            <AhaSection algorithms={current.data.aha ?? []} />
            <PodcastSection resources={current.data} />
          </>
        )}
      </div>
    </div>
  );
}

function pages(r: TextbookRef) {
  if (r.bookPageStart == null) return null;
  return r.bookPageEnd && r.bookPageEnd !== r.bookPageStart
    ? `pp. ${r.bookPageStart}–${r.bookPageEnd}`
    : `p. ${r.bookPageStart}`;
}

/** How many printed pages a reference spans, counting both ends (pp. 109–113 is 5 pages). */
function pageCount(r: TextbookRef) {
  if (r.bookPageStart == null) return null;
  const end = r.bookPageEnd != null && r.bookPageEnd >= r.bookPageStart ? r.bookPageEnd : r.bookPageStart;
  return end - r.bookPageStart + 1;
}

const BOOK_HEADINGS = [
  { book: "Harrison 22e", label: "Harrison’s 22e", always: true },
  { book: "Kumar & Clark 9e", label: "Kumar & Clark 9e", always: true },
  { book: "Talley & O'Connor 9e", label: "Talley & O’Connor 9e", always: false },
  { book: "SAASP 2026", label: "SAASP antibiotic prescribing guide 2026", always: false },
] as const;

function TextbookSection({ refs }: { refs: TextbookRef[] }) {
  // Harrison's and Kumar & Clark always show (with "no pages mapped" if empty); the SAASP
  // antibiotic guide and Talley & O'Connor cover fewer topics, so they show only where they have pages.
  const byBook = BOOK_HEADINGS.map(({ book, label, always }) => ({
    always,
    book,
    label,
    refs: refs.filter((r) => r.book === book),
  })).filter(({ always, refs }) => always || refs.length > 0);
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Textbooks</h3>
      <div className="space-y-4">
        {byBook.map(({ book, label, refs }) => (
          <div key={book}>
            <h4 className="mb-1 text-sm font-medium">{label}</h4>
            {refs.length === 0 ? (
              <p className="text-sm text-zinc-500">No pages mapped for this topic yet.</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {refs.map((r, i) => (
                  <li key={i} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                        r.refType === "chapter"
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                      }`}
                    >
                      {r.refType === "chapter" ? "Chapter" : "Mention"}
                    </span>
                    <span className="min-w-0">
                      {r.chapterNumber && `Ch ${r.chapterNumber} `}
                      {r.chapterTitle}
                      {pages(r) && <span className="text-zinc-500"> · {pages(r)}</span>}
                    </span>
                    {pageCount(r) != null && (
                      <span
                        className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-sky-800 dark:bg-sky-950 dark:text-sky-300"
                        title="Length of this reading in pages"
                      >
                        {pageCount(r)} {pageCount(r) === 1 ? "page" : "pages"}
                      </span>
                    )}
                    {r.textbookSlug && r.pdfPageStart != null && (
                      <Link
                        href={`/textbooks?book=${r.textbookSlug}&page=${r.pdfPageStart}&from=topic%20box`}
                        className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-300"
                      >
                        Open in reader →
                      </Link>
                    )}
                    {r.note && <span className="basis-full pl-1 text-xs text-zinc-500">{r.note}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function IbccSection({ chapters }: { chapters: { slug: string; title: string }[] }) {
  if (!chapters.length) return null;
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Internet Book of Critical Care</h3>
      <ul className="space-y-1.5 text-sm">
        {chapters.map((c) => (
          <li key={c.slug} className="flex flex-wrap items-baseline gap-x-2">
            <span className="min-w-0">{c.title}</span>
            <Link
              href={`/textbooks/ibcc?ch=${encodeURIComponent(c.slug)}`}
              className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-300"
            >
              Open in app →
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AhaSection({ algorithms }: { algorithms: { id: string; title: string }[] }) {
  if (!algorithms.length) return null;
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">AHA resuscitation algorithms (2025)</h3>
      <ul className="space-y-1.5 text-sm">
        {algorithms.map((a) => (
          <li key={a.id} className="flex flex-wrap items-baseline gap-x-2">
            <span className="min-w-0">{a.title}</span>
            <Link href={ahaHref(a.id)} className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-300">
              Open in app →
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PodcastSection({ resources }: { resources: TopicResources }) {
  const { current, playing, play, toggle } = usePlayer();
  const [showAll, setShowAll] = useState(false);
  const { data: tagged } = useTaggedEpisodes(resources.id);
  // Episodes you tagged with this topic come first; an automatic match for the same episode is dropped.
  const mine: PodcastRef[] = (tagged ?? []).map((e) => ({ ...e, matchedTerm: "" }));
  const mineIds = new Set(mine.map((e) => e.id));
  // Episodes the Podcasts tab's Refresh button found, until the index has them.
  const { data: found } = useNewEpisodes();
  const isIndexed = episodeMatcher(resources.podcasts);
  const recent = (found?.episodes ?? []).flatMap((e): PodcastRef[] => {
    const match = e.topics.find((t) => t.topicId === resources.id);
    if (!match || isIndexed(e)) return [];
    return [{ id: e.id, show: e.show, showName: e.showName, title: e.title, date: e.date, link: e.link, matchedTerm: match.matchedTerm }];
  });
  const matched = [...recent, ...resources.podcasts].sort((a, b) => b.date.localeCompare(a.date));
  const all = [...mine, ...matched.filter((e) => !mineIds.has(e.id))];
  const episodes = showAll ? all : all.slice(0, PODCASTS_SHOWN);

  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
        Podcast episodes ({all.length})
      </h3>
      {all.length === 0 ? (
        <p className="text-sm text-zinc-500">
          No episode titles in the index mention this topic. You can tag episodes with it in the{" "}
          <Link href="/podcasts" className="font-medium text-teal-700 hover:underline dark:text-teal-300">
            Podcasts
          </Link>{" "}
          tab.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
          {episodes.map((e) => {
            const isCurrent = current?.id === e.id;
            return (
              <li key={e.id} className="flex items-start gap-3 py-2">
                {e.show ? (
                  <button
                    type="button"
                    onClick={() =>
                      isCurrent
                        ? toggle()
                        : play({ id: e.id, show: e.show!, title: e.title, link: e.link, date: e.date, showName: e.showName }, "topic box")
                    }
                    aria-label={isCurrent && playing ? `Pause ${e.title}` : `Play ${e.title}`}
                    className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-600 text-xs text-white hover:bg-teal-700"
                  >
                    {isCurrent && playing ? "❚❚" : "▶"}
                  </button>
                ) : (
                  <span className="h-7 w-7 shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <a href={e.link} target="_blank" rel="noreferrer" className="hover:underline">
                    {e.title}
                  </a>
                  <div className="text-xs text-zinc-500">
                    {e.showName} · {e.date} · {mineIds.has(e.id) ? "tagged by you" : `matched “${e.matchedTerm}”`}
                  </div>
                  {e.show && (
                    <PlaylistButtons
                      episode={{ id: e.id, show: e.show, title: e.title, link: e.link, date: e.date, showName: e.showName }}
                      className="mt-1"
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {all.length > PODCASTS_SHOWN && (
        <button
          type="button"
          onClick={() => setShowAll((s) => !s)}
          className="mt-2 text-xs font-medium text-teal-700 hover:underline dark:text-teal-300"
        >
          {showAll ? "Show fewer" : `Show all ${all.length} episodes`}
        </button>
      )}
    </section>
  );
}
