"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { addSyllabusEntryAction, type ActionResult } from "@/app/priorities/actions";
import type { ListPosition } from "@/lib/priorities/types";
import type { TextbookRef, TopicResources } from "@/lib/resources/types";
import { usePlayer } from "@/components/podcasts/PlayerProvider";

export type SelectedTopic = {
  name: string;
  /** Syllabus section heading as written, e.g. "DISORDERS OF THE CARDIOVASCULAR SYSTEM". */
  section: string;
  topicSlug: string;
  topicTitle: string;
  kind: string;
  groupLabel: string;
};

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: TopicResources };

const CATEGORY_LABEL: Record<string, string> = {
  presentation: "Presentation",
  must_know: "Must know",
  must_recognise: "Must recognise",
  procedure: "Procedure",
  interpretation: "Interpretation",
  topic: "Topic",
};

function bookLabel(book: string) {
  const m = book.match(/^(.*) (\d+)e$/);
  if (!m) return book;
  const n = Number(m[2]);
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${m[1]} (${n}${suffix} ed.)`;
}

/** The box that opens when you click a syllabus entry: its textbook chapters, pages and podcast episodes. */
export function TopicResourcesBox({
  topic,
  inList,
  onClose,
  onResult,
}: {
  topic: SelectedTopic;
  inList: boolean;
  onClose: () => void;
  onResult: (result: ActionResult) => void;
}) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [pending, startTransition] = useTransition();
  const { current, playing, play, toggle } = usePlayer();

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ section: topic.section, name: topic.name, kind: topic.kind });
    fetch(`/api/topic-resources?${params}`, { signal: controller.signal })
      .then(async (res) => {
        const body = await res.json();
        setState(res.ok ? { status: "ready", data: body } : { status: "error", message: body.error });
      })
      .catch((err) => {
        if (err.name !== "AbortError") setState({ status: "error", message: "Couldn't load resources." });
      });
    return () => controller.abort();
  }, [topic.section, topic.name, topic.kind]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const add = (position: ListPosition) =>
    startTransition(async () => onResult(await addSyllabusEntryAction(topic.name, topic.topicSlug, position)));

  const data = state.status === "ready" ? state.data : null;
  const byBook = new Map<string, TextbookRef[]>();
  for (const r of data?.textbooks ?? []) byBook.set(r.book, [...(byBook.get(r.book) ?? []), r]);

  return (
    <div className="fixed inset-0 z-30 flex justify-end" role="dialog" aria-modal="true" aria-label={topic.name}>
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/30" />
      <aside className="relative flex h-full w-full max-w-xl flex-col overflow-y-auto bg-white shadow-xl dark:bg-zinc-900">
        <header className="sticky top-0 border-b border-zinc-200 bg-white px-5 py-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold">{topic.name}</h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                {data?.chapter ?? topic.topicTitle} · {data ? CATEGORY_LABEL[data.category] ?? data.category : topic.groupLabel}
              </p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="rounded px-2 py-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
              ✕
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-zinc-500">{inList ? "On your review list ✓" : "Review list:"}</span>
            {(["top", "bottom"] as const).map((p) => (
              <button
                key={p}
                type="button"
                disabled={pending}
                onClick={() => add(p)}
                className="rounded-md bg-teal-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-50"
              >
                {inList ? "Move" : "Add"} to {p}
              </button>
            ))}
          </div>
        </header>

        <div className="space-y-6 px-5 py-4">
          {state.status === "loading" && <p className="text-sm text-zinc-500">Loading…</p>}
          {state.status === "error" && <p className="text-sm text-rose-600">{state.message}</p>}

          {data && (
            <>
              {[...byBook.entries()].map(([book, refs]) => (
                <section key={book}>
                  <h3 className="mb-2 text-sm font-semibold">{bookLabel(book)}</h3>
                  <ul className="space-y-1.5 text-sm">
                    {refs.map((r, i) => (
                      <li key={i} className="flex gap-2">
                        <span
                          className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            r.refType === "chapter"
                              ? "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300"
                              : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                          }`}
                        >
                          {r.refType}
                        </span>
                        <span className="min-w-0">
                          {r.chapterTitle && (
                            <span className="font-medium">
                              {r.chapterNumber ? `Ch ${r.chapterNumber} ` : ""}
                              {r.chapterTitle}
                              {" · "}
                            </span>
                          )}
                          {r.bookPageStart != null ? (
                            <>
                              {r.bookPageEnd && r.bookPageEnd !== r.bookPageStart
                                ? `pp. ${r.bookPageStart}–${r.bookPageEnd}`
                                : `p. ${r.bookPageStart}`}
                              {r.readerHref && (
                                <>
                                  {" "}
                                  <Link href={r.readerHref} className="text-teal-700 hover:underline dark:text-teal-300">
                                    open PDF p. {r.pdfPageStart} →
                                  </Link>
                                </>
                              )}
                            </>
                          ) : null}
                          {r.note && <span className="block text-xs text-zinc-500">{r.note}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              {byBook.size === 0 && <p className="text-sm text-zinc-500">No textbook references in the database.</p>}

              <section>
                <h3 className="mb-2 text-sm font-semibold">Podcast episodes ({data.podcasts.length})</h3>
                {data.podcasts.length === 0 ? (
                  <p className="text-sm text-zinc-500">No episode titles mention this topic.</p>
                ) : (
                  <ul className="space-y-2">
                    {data.podcasts.map((p) => {
                      const ep = p.episode;
                      const isCurrent = ep && current?.id === ep.id;
                      return (
                        <li key={p.url} className="flex items-start gap-2 text-sm">
                          <button
                            type="button"
                            disabled={!ep}
                            onClick={() =>
                              ep &&
                              (isCurrent
                                ? toggle()
                                : play({ id: ep.id, show: ep.show, link: ep.link, title: p.title, date: p.date ?? "", showName: ep.showName }))
                            }
                            aria-label={isCurrent && playing ? `Pause ${p.title}` : `Play ${p.title}`}
                            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-teal-600 text-[10px] text-teal-700 hover:bg-teal-600 hover:text-white disabled:opacity-30 dark:text-teal-300"
                          >
                            {isCurrent && playing ? "❚❚" : "▶"}
                          </button>
                          <span className="min-w-0">
                            <span className="font-medium">{p.title}</span>
                            <span className="block text-xs text-zinc-500">
                              {p.podcast} · {p.date} ·{" "}
                              <a href={p.url} target="_blank" rel="noreferrer" className="hover:underline">
                                show notes ↗
                              </a>
                              {" · matched “"}
                              {p.matchedTerm}
                              {"”"}
                            </span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
