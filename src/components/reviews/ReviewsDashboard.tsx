"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { ActionResult } from "@/lib/priorities/types";
import { deleteReview, useAllReviews } from "@/lib/reviews/client";
import { buildReviewOverview } from "@/lib/reviews/overview";
import { TopicResourcesDialog, type SelectedEntry } from "@/components/topics/TopicResourcesDialog";
import {
  REVIEW_DEPTHS,
  type ReviewDepth,
  type ReviewOverview,
  type ReviewTopic,
  type ReviewTopicStatus,
} from "@/lib/reviews/types";
import type { GroupKind } from "@/lib/syllabus/types";

const DEPTH_STYLES: Record<ReviewDepth, string> = {
  brief: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  medium: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
  thorough: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
};

const CATEGORY_LABELS: Record<string, string> = {
  presentation: "Presentation",
  must_know: "Must know",
  must_recognise: "Must recognise",
  procedure: "Procedure",
  interpretation: "Interpretation",
  topic: "Topic",
};

function isoDate(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function daysFromToday(iso: string) {
  const today = new Date(`${isoDate(new Date())}T00:00:00`).getTime();
  return Math.round((new Date(`${iso}T00:00:00`).getTime() - today) / 86400000);
}

function relative(iso: string) {
  const days = daysFromToday(iso);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" });
}

function Depth({ depth }: { depth: ReviewDepth }) {
  return <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${DEPTH_STYLES[depth]}`}>{depth}</span>;
}

type SortKey = "syllabus" | "oldest" | "newest" | "most" | "next";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "oldest", label: "Longest since last review" },
  { key: "newest", label: "Most recently reviewed" },
  { key: "most", label: "Most reviews" },
  { key: "next", label: "Next review date" },
  { key: "syllabus", label: "Syllabus order" },
];

/** The Reviews tab with your reviews from Firestore, kept up to date. topics: every syllabus topic, in order. */
export function ReviewsLive({ topics }: { topics: ReviewTopic[] }) {
  const { data, error } = useAllReviews();
  const overview = useMemo(() => (data ? buildReviewOverview(topics, data) : null), [topics, data]);
  if (error) return <p className="text-sm text-rose-600">Couldn&apos;t load your reviews: {error}</p>;
  if (!overview) return <p className="text-sm text-zinc-500">Loading…</p>;
  return <ReviewsDashboard overview={overview} />;
}

/** The Reviews tab: what's due, coverage per chapter, every reviewed topic, and the full log. */
export function ReviewsDashboard({ overview }: { overview: ReviewOverview }) {
  const [selected, setSelected] = useState<(SelectedEntry & { id: number }) | null>(null);
  const [status, setStatus] = useState<ActionResult | null>(null);
  const nextId = useRef(0);
  const [pending, startTransition] = useTransition();

  const [chapter, setChapter] = useState("");
  const [depth, setDepth] = useState<"" | ReviewDepth>("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("oldest");

  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(null), 4000);
    return () => clearTimeout(timer);
  }, [status]);

  const open = (t: ReviewTopic) =>
    setSelected({
      name: t.name,
      section: t.section,
      kind: t.kind as GroupKind,
      syllabusTopic: t.syllabusTopic,
      inList: false,
      id: ++nextId.current,
    });

  const today = isoDate(new Date());
  const { topics, log, chapters, totalTopics } = overview;
  const reviewedTopics = topics.filter((t) => t.reviewCount > 0).length;
  const planned = topics
    .filter((t): t is ReviewTopicStatus & { nextReviewOn: string } => t.nextReviewOn !== null)
    .sort((a, b) => a.nextReviewOn.localeCompare(b.nextReviewOn));
  const due = planned.filter((t) => t.nextReviewOn <= today);
  const nextWeek = planned.filter((t) => t.nextReviewOn > today && daysFromToday(t.nextReviewOn) <= 7);

  const q = query.trim().toLowerCase();
  const matches = (t: ReviewTopic) =>
    (!chapter || t.chapter === chapter) && (!q || t.name.toLowerCase().includes(q));

  const sortedTopics = useMemo(() => {
    const list = topics.filter((t) => t.reviewCount > 0);
    const by: Record<SortKey, (a: ReviewTopicStatus, b: ReviewTopicStatus) => number> = {
      syllabus: () => 0,
      oldest: (a, b) => (a.lastReviewedOn ?? "").localeCompare(b.lastReviewedOn ?? ""),
      newest: (a, b) => (b.lastReviewedOn ?? "").localeCompare(a.lastReviewedOn ?? ""),
      most: (a, b) => b.reviewCount - a.reviewCount,
      next: (a, b) => (a.nextReviewOn ?? "9999").localeCompare(b.nextReviewOn ?? "9999"),
    };
    return [...list].sort(by[sort]);
  }, [topics, sort]);

  const remove = (eventId: string) =>
    startTransition(async () => {
      const result = await deleteReview(eventId);
      if (!result.ok) setStatus({ ok: false, error: result.error });
    });

  const filteredLog = log.filter((e) => matches(e) && (!depth || e.depth === depth));

  if (log.length === 0 && planned.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-zinc-300 p-8 text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
        No reviews yet. Open any condition (click it on the Part II topics tab, or hover it in the topics bar on the
        left) and use <strong className="font-medium">Your reviews</strong> to log a brief, medium or thorough review
        or plan the next one. Everything you log shows up here.
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Topics reviewed" value={`${reviewedTopics} / ${totalTopics}`} note={`${Math.round((reviewedTopics / totalTopics) * 100)}% of the syllabus`} />
        <Stat label="Reviews logged" value={String(log.length)} note={depthSplit(log.map((e) => e.depth))} />
        <Stat label="Due now" value={String(due.length)} note="planned for today or earlier" tone={due.length ? "alert" : undefined} />
        <Stat label="Planned this week" value={String(nextWeek.length)} note="in the next 7 days" />
      </div>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Due and planned</h2>
        {planned.length === 0 ? (
          <p className="text-sm text-zinc-500">No reviews planned. Set a next review date in a topic&apos;s box.</p>
        ) : (
          <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {planned.map((t) => {
              const days = daysFromToday(t.nextReviewOn);
              return (
                <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-sm">
                  <span
                    className={`w-36 font-medium ${
                      days < 0 ? "text-rose-600" : days === 0 ? "text-amber-600 dark:text-amber-400" : "text-zinc-600 dark:text-zinc-400"
                    }`}
                  >
                    {formatDate(t.nextReviewOn)}
                    <span className="block text-xs font-normal">{days < 0 ? `overdue, ${relative(t.nextReviewOn)}` : relative(t.nextReviewOn)}</span>
                  </span>
                  <TopicName topic={t} onOpen={open} />
                  <span className="ml-auto flex items-center gap-2 text-xs text-zinc-500">
                    {t.lastReviewedOn && t.lastDepth ? (
                      <>
                        last {formatDate(t.lastReviewedOn)} <Depth depth={t.lastDepth} />
                      </>
                    ) : (
                      "not reviewed yet"
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Coverage by chapter</h2>
        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-zinc-500">
              <tr className="border-b border-zinc-200 dark:border-zinc-800">
                <th className="px-4 py-2 font-medium">Chapter</th>
                <th className="px-4 py-2 font-medium">Topics reviewed</th>
                <th className="px-4 py-2 text-right font-medium">Thoroughly</th>
                <th className="px-4 py-2 text-right font-medium">Reviews</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {chapters.map((c) => (
                <tr key={c.chapter}>
                  <td className="px-4 py-2">
                    <button
                      type="button"
                      onClick={() => setChapter(chapter === c.chapter ? "" : c.chapter)}
                      className={`text-left hover:underline ${chapter === c.chapter ? "font-semibold text-teal-700 dark:text-teal-300" : ""}`}
                      title="Filter the lists below to this chapter"
                    >
                      {c.chapter}
                    </button>
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-32 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                        <div className="h-full bg-teal-600" style={{ width: `${(c.reviewed / c.topics) * 100}%` }} />
                      </div>
                      <span className="text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                        {c.reviewed} / {c.topics}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{c.thorough}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{c.reviews}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="sticky top-[86px] z-[5] -mx-2 flex flex-wrap items-center gap-2 bg-zinc-50/95 px-2 py-2 backdrop-blur dark:bg-zinc-950/95">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by topic name"
          aria-label="Filter by topic name"
          className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        <select
          value={chapter}
          onChange={(e) => setChapter(e.target.value)}
          aria-label="Chapter"
          className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        >
          <option value="">All chapters</option>
          {chapters.map((c) => (
            <option key={c.chapter} value={c.chapter}>
              {c.chapter}
            </option>
          ))}
        </select>
      </div>

      <section>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="flex-1 text-lg font-semibold">Reviewed topics</h2>
          <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
            Sort
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
              className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            >
              {SORTS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-zinc-500">
              <tr className="border-b border-zinc-200 dark:border-zinc-800">
                <th className="px-4 py-2 font-medium">Topic</th>
                <th className="px-4 py-2 text-right font-medium">Reviews</th>
                <th className="px-4 py-2 font-medium">Last reviewed</th>
                <th className="px-4 py-2 font-medium">Next review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {sortedTopics.filter(matches).map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-2">
                    <TopicName topic={t} onOpen={open} />
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{t.reviewCount}</td>
                  <td className="px-4 py-2 whitespace-nowrap">
                    {t.lastReviewedOn && (
                      <>
                        {formatDate(t.lastReviewedOn)} {t.lastDepth && <Depth depth={t.lastDepth} />}
                        <span className="block text-xs text-zinc-500">{relative(t.lastReviewedOn)}</span>
                      </>
                    )}
                  </td>
                  <td className="px-4 py-2 whitespace-nowrap">
                    {t.nextReviewOn ? (
                      <span className={t.nextReviewOn < today ? "text-rose-600" : ""}>
                        {formatDate(t.nextReviewOn)}
                        <span className="block text-xs text-zinc-500">{relative(t.nextReviewOn)}</span>
                      </span>
                    ) : (
                      <span className="text-zinc-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {sortedTopics.filter(matches).length === 0 && <p className="px-4 py-3 text-sm text-zinc-500">No reviewed topics match.</p>}
        </div>
      </section>

      <section>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="flex-1 text-lg font-semibold">Review log</h2>
          <div className="flex gap-1 text-xs">
            {(["", ...REVIEW_DEPTHS] as const).map((d) => (
              <button
                key={d || "all"}
                type="button"
                onClick={() => setDepth(d)}
                className={`rounded px-2 py-1 font-medium capitalize ${
                  depth === d ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
                }`}
              >
                {d || "All depths"}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-zinc-500">
              <tr className="border-b border-zinc-200 dark:border-zinc-800">
                <th className="px-4 py-2 font-medium">Date</th>
                <th className="px-4 py-2 font-medium">Topic</th>
                <th className="px-4 py-2 font-medium">Depth</th>
                <th className="px-4 py-2 font-medium">Notes</th>
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {filteredLog.map((e) => (
                <tr key={e.eventId} className="group">
                  <td className="whitespace-nowrap px-4 py-2">{formatDate(e.reviewedOn)}</td>
                  <td className="px-4 py-2">
                    <TopicName topic={e} onOpen={open} />
                  </td>
                  <td className="px-4 py-2">
                    <Depth depth={e.depth} />
                  </td>
                  <td className="px-4 py-2 text-zinc-600 dark:text-zinc-400">{e.notes}</td>
                  <td className="px-2 py-2 text-right">
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => remove(e.eventId)}
                      title="Delete this review"
                      aria-label={`Delete the ${e.depth} review of ${e.name} on ${e.reviewedOn}`}
                      className="invisible text-zinc-400 hover:text-rose-600 group-hover:visible"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filteredLog.length === 0 && <p className="px-4 py-3 text-sm text-zinc-500">No reviews match.</p>}
        </div>
      </section>

      {selected && (
        <TopicResourcesDialog
          key={selected.id}
          source="reviews"
          entry={selected}
          onClose={() => {
            setSelected((s) => (s?.id === selected.id ? null : s));
          }}
          onResult={setStatus}
        />
      )}
      {status && (
        <div
          role="status"
          className={`fixed bottom-20 left-1/2 z-30 -translate-x-1/2 rounded-md px-4 py-2 text-sm text-white shadow-lg ${
            status.ok ? "bg-zinc-900 dark:bg-zinc-700" : "bg-rose-600"
          }`}
        >
          {status.ok ? status.message : status.error}
          <button type="button" onClick={() => setStatus(null)} className="ml-3 text-white/70 hover:text-white" aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}
    </div>
  );
}

function depthSplit(depths: ReviewDepth[]) {
  const counts = REVIEW_DEPTHS.map((d) => `${depths.filter((x) => x === d).length} ${d}`);
  return counts.join(" · ");
}

function Stat({ label, value, note, tone }: { label: string; value: string; note: string; tone?: "alert" }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone === "alert" ? "text-rose-600" : ""}`}>{value}</div>
      <div className="text-xs text-zinc-500">{note}</div>
    </div>
  );
}

function TopicName({ topic, onOpen }: { topic: ReviewTopic; onOpen: (t: ReviewTopic) => void }) {
  return (
    <span>
      <button
        type="button"
        onClick={() => onOpen(topic)}
        className="text-left font-medium hover:text-teal-700 hover:underline dark:hover:text-teal-300"
        title="Open its resources and reviews"
      >
        {topic.name}
      </button>
      <span className="block text-xs text-zinc-500">
        {topic.chapter} · {CATEGORY_LABELS[topic.category] ?? topic.category}
      </span>
    </span>
  );
}
