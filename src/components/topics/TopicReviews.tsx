"use client";

import { useEffect, useState, useTransition } from "react";
import {
  deleteReviewAction,
  getReviewStatusAction,
  logReviewAction,
  setNextReviewAction,
  type ReviewResult,
} from "@/app/actions/reviews";
import { REVIEW_DEPTHS, type ReviewDepth, type TopicReviewStatus } from "@/lib/reviews/types";

/** A date as YYYY-MM-DD in local time. */
function isoDate(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addDays(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return isoDate(d);
}

function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" });
}

function relative(iso: string) {
  const days = Math.round((new Date(`${iso}T00:00:00`).getTime() - new Date(`${isoDate(new Date())}T00:00:00`).getTime()) / 86400000);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

const DEPTH_STYLES: Record<ReviewDepth, string> = {
  brief: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  medium: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
  thorough: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
};

const PLAN_SHORTCUTS = [
  { label: "3 days", days: 3 },
  { label: "1 week", days: 7 },
  { label: "1 month", days: 30 },
];

/**
 * Your review history for one topic (data/reviews.sqlite): log a review at a depth, see past
 * reviews, and plan the next one.
 */
export function TopicReviews({ section, name }: { section: string; name: string }) {
  const [status, setStatus] = useState<TopicReviewStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reviewedOn, setReviewedOn] = useState(() => isoDate(new Date()));
  const [pending, startTransition] = useTransition();

  const apply = (result: ReviewResult) => {
    if (result.ok) {
      setStatus(result.status);
      setError(null);
    } else setError(result.error);
  };

  useEffect(() => {
    let live = true;
    getReviewStatusAction(section, name).then((r) => live && apply(r));
    return () => {
      live = false;
    };
  }, [section, name]);

  const act = (fn: () => Promise<ReviewResult>) => startTransition(async () => apply(await fn()));

  const last = status?.events[0];
  const today = isoDate(new Date());
  const overdue = status?.nextReviewOn && status.nextReviewOn < today;

  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Your reviews</h3>
      {error && <p className="mb-2 text-sm text-rose-600">{error}</p>}
      {!status && !error && <p className="text-sm text-zinc-500">Loading…</p>}
      {status && (
        <div className="space-y-3 text-sm">
          <p className="text-zinc-600 dark:text-zinc-400">
            {last ? (
              <>
                Reviewed {status.events.length} {status.events.length === 1 ? "time" : "times"}. Last:{" "}
                {formatDate(last.reviewedOn)} ({relative(last.reviewedOn)}),{" "}
                <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${DEPTH_STYLES[last.depth]}`}>{last.depth}</span>
              </>
            ) : (
              "Not reviewed yet."
            )}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-zinc-600 dark:text-zinc-400">Log a review on</span>
            <input
              type="date"
              value={reviewedOn}
              max={today}
              onChange={(e) => setReviewedOn(e.target.value)}
              aria-label="Date of the review"
              className="rounded border border-zinc-300 bg-white px-2 py-0.5 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            />
            {REVIEW_DEPTHS.map((depth) => (
              <button
                key={depth}
                type="button"
                disabled={pending || !reviewedOn}
                onClick={() => act(() => logReviewAction(section, name, depth, reviewedOn))}
                title={`Log a ${depth} review`}
                className={`rounded px-2 py-1 text-xs font-medium capitalize hover:opacity-80 disabled:opacity-50 ${DEPTH_STYLES[depth]}`}
              >
                {depth}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className={overdue ? "font-medium text-rose-600" : "text-zinc-600 dark:text-zinc-400"}>
              Next review{overdue && " (overdue)"}
            </span>
            <input
              type="date"
              value={status.nextReviewOn ?? ""}
              onChange={(e) => act(() => setNextReviewAction(section, name, e.target.value || null))}
              aria-label="Date of the next review"
              className="rounded border border-zinc-300 bg-white px-2 py-0.5 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            />
            {status.nextReviewOn && <span className="text-xs text-zinc-500">{relative(status.nextReviewOn)}</span>}
            {PLAN_SHORTCUTS.map((s) => (
              <button
                key={s.days}
                type="button"
                disabled={pending}
                onClick={() => act(() => setNextReviewAction(section, name, addDays(s.days)))}
                className="rounded border border-zinc-300 px-1.5 py-0.5 text-xs text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                +{s.label}
              </button>
            ))}
            {status.nextReviewOn && (
              <button
                type="button"
                disabled={pending}
                onClick={() => act(() => setNextReviewAction(section, name, null))}
                className="text-xs text-zinc-500 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100"
              >
                Clear
              </button>
            )}
          </div>

          {status.events.length > 0 && (
            <ul className="space-y-1 border-l-2 border-zinc-200 pl-3 dark:border-zinc-800">
              {status.events.map((e) => (
                <li key={e.id} className="group flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                  <span className="w-24">{formatDate(e.reviewedOn)}</span>
                  <span className={`rounded px-1.5 py-0.5 font-medium ${DEPTH_STYLES[e.depth]}`}>{e.depth}</span>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => act(() => deleteReviewAction(section, name, e.id))}
                    aria-label={`Delete the ${e.depth} review on ${e.reviewedOn}`}
                    title="Delete this review"
                    className="invisible text-zinc-400 hover:text-rose-600 group-hover:visible"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
