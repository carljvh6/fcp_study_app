"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { setChapterProgress, useChapterProgress, useReaderState } from "@/lib/chapters/client";
import {
  chapterAt,
  chaptersOf,
  IMPORTANCE,
  IMPORTANCE_LABEL,
  STATUS_LABEL,
  STATUSES,
  type Chapter,
  type ChapterProgress,
  type Importance,
  type ReadStatus,
} from "@/lib/chapters/data";

const selectClass =
  "rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm shadow-sm dark:border-zinc-700 dark:bg-zinc-900";

const IMPORTANCE_STYLE: Record<Importance, string> = {
  high: "bg-rose-600 text-white border-rose-600",
  medium: "bg-amber-500 text-white border-amber-500",
  low: "bg-sky-600 text-white border-sky-600",
  none: "bg-zinc-500 text-white border-zinc-500",
};

const STATUS_STYLE: Record<ReadStatus, string> = {
  not_started: "",
  in_progress: "text-amber-700 dark:text-amber-300",
  finished: "text-teal-700 dark:text-teal-300",
};

type ImportanceFilter = "all" | Importance | "unset";
type StatusFilter = "all" | ReadStatus | "not_finished";

/** A group of chapters under one heading (a part, or a section within a part). */
type Group = { key: string; part: string | null; section: string | null; chapters: Chapter[] };

function groupChapters(chapters: readonly Chapter[]): Group[] {
  const groups: Group[] = [];
  for (const c of chapters) {
    const key = `${c.part ?? ""}|${c.section ?? ""}`;
    const last = groups.at(-1);
    if (last?.key === key) last.chapters.push(c);
    else groups.push({ key, part: c.part, section: c.section, chapters: [c] });
  }
  return groups;
}

/**
 * The chapter list of a book. Mark each chapter's importance (High / Medium / Low / None) and how
 * far you are (Not started / In progress / Finished); filter on both; open a chapter in the reader.
 */
export function ChaptersPanel({ bookSlug }: { bookSlug: string }) {
  const chapters = chaptersOf(bookSlug);
  const { data: progress, error } = useChapterProgress(bookSlug);
  const { data: reader } = useReaderState();
  const [importance, setImportance] = useState<ImportanceFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [text, setText] = useState("");

  const lastPage = reader?.[bookSlug]?.page ?? null;
  const lastChapterId = lastPage ? (chapterAt(bookSlug, lastPage)?.id ?? null) : null;

  const p = (c: Chapter): ChapterProgress | undefined => progress?.get(c.id);
  const statusOf = (c: Chapter): ReadStatus => p(c)?.status ?? "not_started";

  const filtered = useMemo(() => {
    const words = text.trim().toLowerCase();
    return chapters.filter((c) => {
      const mark = progress?.get(c.id);
      const imp = mark?.importance ?? null;
      const st = mark?.status ?? "not_started";
      if (importance === "unset" ? imp !== null : importance !== "all" && imp !== importance) return false;
      if (status === "not_finished" ? st === "finished" : status !== "all" && st !== status) return false;
      if (words && !`${c.number} ${c.title}`.toLowerCase().includes(words)) return false;
      return true;
    });
  }, [chapters, progress, importance, status, text]);

  const filtering = importance !== "all" || status !== "all" || text.trim() !== "";
  const groups = useMemo(() => groupChapters(filtered), [filtered]);

  // Progress: finished / in progress overall, and finished per importance.
  const summary = useMemo(() => {
    const count = (list: readonly Chapter[]) => ({
      total: list.length,
      finished: list.filter((c) => (progress?.get(c.id)?.status ?? "not_started") === "finished").length,
      inProgress: list.filter((c) => progress?.get(c.id)?.status === "in_progress").length,
    });
    return {
      all: count(chapters),
      byImportance: IMPORTANCE.map((i) => ({
        importance: i,
        ...count(chapters.filter((c) => progress?.get(c.id)?.importance === i)),
      })).filter((x) => x.total > 0),
    };
  }, [chapters, progress]);

  if (!chapters.length) return <p className="text-sm text-zinc-500">There&apos;s no chapter list for this book.</p>;

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-zinc-200 bg-white p-3 text-sm dark:border-zinc-800 dark:bg-zinc-900">
        <p>
          <span className="font-medium">
            Finished {summary.all.finished} of {summary.all.total} chapters
          </span>
          {summary.all.inProgress > 0 && <span className="text-zinc-500"> · {summary.all.inProgress} in progress</span>}
        </p>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
          <div
            className="h-full bg-teal-600"
            style={{ width: `${(100 * summary.all.finished) / Math.max(1, summary.all.total)}%` }}
          />
        </div>
        {summary.byImportance.length > 0 && (
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-zinc-600 dark:text-zinc-400">
            {summary.byImportance.map((x) => (
              <span key={x.importance}>
                {IMPORTANCE_LABEL[x.importance]}: {x.finished}/{x.total} finished
                {x.inProgress > 0 ? `, ${x.inProgress} in progress` : ""}
              </span>
            ))}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Find a chapter"
          aria-label="Find a chapter"
          className="min-w-0 flex-1 basis-48 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm shadow-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <select
          value={importance}
          onChange={(e) => setImportance(e.target.value as ImportanceFilter)}
          aria-label="Importance"
          className={selectClass}
        >
          <option value="all">Any importance</option>
          {IMPORTANCE.map((i) => (
            <option key={i} value={i}>
              {IMPORTANCE_LABEL[i]}
            </option>
          ))}
          <option value="unset">Not marked</option>
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
          aria-label="Status"
          className={selectClass}
        >
          <option value="all">Any status</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
          <option value="not_finished">Not finished</option>
        </select>
      </div>

      {error && <p className="text-sm text-rose-600">Couldn&apos;t load your marks: {error}</p>}
      <p className="text-xs text-zinc-500">
        {filtered.length} chapter{filtered.length === 1 ? "" : "s"}
        {progress === null && !error ? " · loading your marks…" : ""}
      </p>

      <div className="space-y-2">
        {groups.map((g) => {
          const done = g.chapters.filter((c) => statusOf(c) === "finished").length;
          return (
            <details
              key={g.key}
              // Open while filtering, so matches show; otherwise open the group you were last reading in.
              open={filtering || (lastChapterId !== null && g.chapters.some((c) => c.id === lastChapterId)) || undefined}
              className="overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
            >
              <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-2 px-3 py-2 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                <span className="font-medium">{g.part ?? "Chapters"}</span>
                {g.section && <span className="text-zinc-600 dark:text-zinc-400">› {g.section}</span>}
                <span className="ml-auto text-xs tabular-nums text-zinc-500">
                  {done}/{g.chapters.length} finished
                </span>
              </summary>
              <ul className="divide-y divide-zinc-200 border-t border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                {g.chapters.map((c) => (
                  <ChapterRow
                    key={c.id}
                    bookSlug={bookSlug}
                    chapter={c}
                    mark={p(c)}
                    lastRead={c.id === lastChapterId ? lastPage : null}
                  />
                ))}
              </ul>
            </details>
          );
        })}
      </div>
    </div>
  );
}

function ChapterRow({
  bookSlug,
  chapter: c,
  mark,
  lastRead,
}: {
  bookSlug: string;
  chapter: Chapter;
  mark: ChapterProgress | undefined;
  lastRead: number | null;
}) {
  const st = mark?.status ?? "not_started";
  const imp = mark?.importance ?? null;
  const pages = c.bookPageStart ? `p. ${c.bookPageStart}` : `PDF p. ${c.pdfPageStart}`;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-sm">
      <Link
        href={`/textbooks?book=${bookSlug}&page=${c.pdfPageStart}&from=chapters`}
        title="Open this chapter in the reader"
        className={`min-w-0 flex-1 basis-56 hover:text-teal-700 hover:underline dark:hover:text-teal-300 ${
          st === "finished" ? "text-zinc-500 line-through decoration-zinc-400" : ""
        }`}
      >
        <span className="tabular-nums text-zinc-500">{c.number}.</span> {c.title}{" "}
        <span className="text-xs text-zinc-500 no-underline">{pages}</span>
        {lastRead !== null && (
          <span className="ml-2 rounded bg-teal-50 px-1.5 py-0.5 text-xs text-teal-800 dark:bg-teal-950 dark:text-teal-200">
            last read, p. {lastRead}
          </span>
        )}
      </Link>
      <div className="flex items-center gap-1" role="group" aria-label={`Importance of chapter ${c.number}`}>
        {IMPORTANCE.map((i) => (
          <button
            key={i}
            type="button"
            aria-pressed={imp === i}
            title={imp === i ? "Click again to clear" : `Mark as ${IMPORTANCE_LABEL[i].toLowerCase()} importance`}
            onClick={() => setChapterProgress(bookSlug, c.id, mark, { importance: imp === i ? null : i })}
            className={`rounded border px-2 py-0.5 text-xs ${
              imp === i
                ? IMPORTANCE_STYLE[i]
                : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
            }`}
          >
            {IMPORTANCE_LABEL[i]}
          </button>
        ))}
      </div>
      <select
        value={st}
        onChange={(e) => setChapterProgress(bookSlug, c.id, mark, { status: e.target.value as ReadStatus })}
        aria-label={`Status of chapter ${c.number}`}
        className={`${selectClass} py-1 text-xs ${STATUS_STYLE[st]}`}
      >
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABEL[s]}
          </option>
        ))}
      </select>
    </li>
  );
}
