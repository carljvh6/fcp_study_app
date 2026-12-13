"use client";

import { useOptimistic, useState, useTransition } from "react";
import {
  createPriorityTopic,
  deletePriorityTopic,
  movePriorityTopic,
  setPriorityTopicDone,
  updatePriorityTopic,
  usePriorityTopics,
} from "@/lib/priorities/client";
import {
  PRIORITIES,
  type ActionResult,
  type ListPosition,
  type MoveDirection,
  type Priority,
  type PriorityTopic,
  type PriorityTopicInput,
} from "@/lib/priorities/types";

type SyllabusOption = { slug: string; title: string };

const PRIORITY_STYLES: Record<Priority, string> = {
  high: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300",
  medium: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  low: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};

const inputClass =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-zinc-700 dark:bg-zinc-900";
const buttonClass =
  "rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800";
const primaryButtonClass =
  "rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50";

/** The review list from Firestore, kept up to date. */
export function PrioritiesLive({ syllabusTopics }: { syllabusTopics: SyllabusOption[] }) {
  const { data: items, error } = usePriorityTopics();
  if (error) return <p className="text-sm text-rose-600">Couldn&apos;t load your review list: {error}</p>;
  if (!items) return <p className="text-sm text-zinc-500">Loading…</p>;
  return <PrioritiesBoard items={items} syllabusTopics={syllabusTopics} />;
}

export function PrioritiesBoard({
  items,
  syllabusTopics,
}: {
  items: PriorityTopic[];
  syllabusTopics: SyllabusOption[];
}) {
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<Priority | "all">("all");
  const [showDone, setShowDone] = useState(true);

  const topicTitle = (slug: string | null) =>
    syllabusTopics.find((t) => t.slug === slug)?.title ?? null;
  const visible = items.filter(
    (i) => (filter === "all" || i.priority === filter) && (showDone || !i.done),
  );
  const openCount = items.filter((i) => !i.done).length;

  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {!adding && (
          <button type="button" className={primaryButtonClass} onClick={() => setAdding(true)}>
            + Add topic
          </button>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1.5">
            <span className="text-zinc-500">Priority</span>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as Priority | "all")}
              className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-900"
            >
              <option value="all">All</option>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {capitalise(p)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={showDone}
              onChange={(e) => setShowDone(e.target.checked)}
            />
            <span className="text-zinc-500">Show reviewed</span>
          </label>
        </div>
      </div>

      {adding && (
        <TopicForm
          syllabusTopics={syllabusTopics}
          positions
          onSubmit={(input, position) => createPriorityTopic(input, position ?? "top")}
          onDone={() => setAdding(false)}
        />
      )}

      <p className="text-xs text-zinc-500">
        {items.length === 0
          ? "No priority topics yet."
          : `${openCount} to review · ${items.length - openCount} reviewed`}
      </p>

      {items.length === 0 && !adding && (
        <div className="rounded-lg border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          Add the topics you want to focus on, with a priority and any notes, or add them straight
          from the Part II topics tab.
        </div>
      )}

      <ol className="space-y-3">
        {visible.map((item) => (
          <TopicItem
            key={item.id}
            item={item}
            index={items.indexOf(item)}
            total={items.length}
            syllabusTitle={topicTitle(item.syllabusTopic)}
            syllabusTopics={syllabusTopics}
          />
        ))}
      </ol>
    </div>
  );
}

function TopicItem({
  item,
  index,
  total,
  syllabusTitle,
  syllabusTopics,
}: {
  item: PriorityTopic;
  index: number;
  total: number;
  syllabusTitle: string | null;
  syllabusTopics: SyllabusOption[];
}) {
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Tick the checkbox straight away instead of waiting for the server round trip.
  const [done, setOptimisticDone] = useOptimistic(item.done);

  const act = (fn: () => Promise<ActionResult>, optimisticDone?: boolean) =>
    startTransition(async () => {
      if (optimisticDone !== undefined) setOptimisticDone(optimisticDone);
      const result = await fn();
      setError(result.ok ? null : result.error);
    });

  if (editing) {
    return (
      <li>
        <TopicForm
          initial={item}
          syllabusTopics={syllabusTopics}
          onSubmit={(input) => updatePriorityTopic(item.id, input)}
          onDone={() => setEditing(false)}
        />
      </li>
    );
  }

  return (
    <li
      className={`rounded-lg border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 ${
        done ? "opacity-60" : ""
      }`}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 w-6 shrink-0 text-right text-sm tabular-nums text-zinc-400">
          {index + 1}.
        </span>
        <input
          type="checkbox"
          aria-label={done ? "Mark as not reviewed" : "Mark as reviewed"}
          title={done ? "Mark as not reviewed" : "Mark as reviewed"}
          checked={done}
          onChange={(e) => {
            const checked = e.target.checked;
            act(() => setPriorityTopicDone(item.id, checked), checked);
          }}
          className="mt-1.5 h-4 w-4 accent-teal-600"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className={`font-medium ${done ? "line-through" : ""}`}>{item.title}</h2>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PRIORITY_STYLES[item.priority]}`}>
              {capitalise(item.priority)}
            </span>
            {syllabusTitle && syllabusTitle !== item.title && (
              <a
                href={`/topics#${item.syllabusTopic}`}
                className="rounded-full bg-sky-50 px-2 py-0.5 text-xs text-sky-800 hover:underline dark:bg-sky-950 dark:text-sky-300"
              >
                {syllabusTitle}
              </a>
            )}
          </div>
          {item.notes && (
            <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-700 dark:text-zinc-300">
              {item.notes}
            </p>
          )}
          {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
        </div>
        <div className="flex shrink-0 gap-1.5">
          {confirmingDelete ? (
            <>
              <button
                type="button"
                disabled={pending}
                className="rounded-md bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                onClick={() => act(() => deletePriorityTopic(item.id))}
              >
                Delete
              </button>
              <button type="button" className={buttonClass} onClick={() => setConfirmingDelete(false)}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <MoveButtons
                disabled={pending}
                isFirst={index === 0}
                isLast={index === total - 1}
                onMove={(direction) => act(() => movePriorityTopic(item.id, direction))}
              />
              <button type="button" className={buttonClass} onClick={() => setEditing(true)}>
                Edit
              </button>
              <button
                type="button"
                className={buttonClass}
                aria-label={`Delete ${item.title}`}
                onClick={() => setConfirmingDelete(true)}
              >
                Delete
              </button>
            </>
          )}
        </div>
      </div>
    </li>
  );
}

function MoveButtons({
  disabled,
  isFirst,
  isLast,
  onMove,
}: {
  disabled: boolean;
  isFirst: boolean;
  isLast: boolean;
  onMove: (direction: MoveDirection) => void;
}) {
  const moves: { direction: MoveDirection; label: string; symbol: string; off: boolean }[] = [
    { direction: "top", label: "Move to top", symbol: "⤒", off: isFirst },
    { direction: "up", label: "Move up", symbol: "↑", off: isFirst },
    { direction: "down", label: "Move down", symbol: "↓", off: isLast },
    { direction: "bottom", label: "Move to bottom", symbol: "⤓", off: isLast },
  ];
  return (
    <div className="flex overflow-hidden rounded-md border border-zinc-300 dark:border-zinc-700">
      {moves.map((m) => (
        <button
          key={m.direction}
          type="button"
          title={m.label}
          aria-label={m.label}
          disabled={disabled || m.off}
          onClick={() => onMove(m.direction)}
          className="bg-white px-2 py-1.5 text-sm hover:bg-zinc-100 disabled:opacity-30 dark:bg-zinc-900 dark:hover:bg-zinc-800"
        >
          {m.symbol}
        </button>
      ))}
    </div>
  );
}

function TopicForm({
  initial,
  syllabusTopics,
  positions = false,
  onSubmit,
  onDone,
}: {
  initial?: PriorityTopicInput;
  syllabusTopics: SyllabusOption[];
  /** Show "Add to top" and "Add to bottom" instead of "Save". */
  positions?: boolean;
  onSubmit: (input: PriorityTopicInput, position?: ListPosition) => Promise<ActionResult>;
  onDone: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [priority, setPriority] = useState<Priority>(initial?.priority ?? "medium");
  const [syllabusTopic, setSyllabusTopic] = useState(initial?.syllabusTopic ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="space-y-3 rounded-lg border border-teal-300 bg-white p-4 shadow-sm dark:border-teal-800 dark:bg-zinc-900"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) {
          setError("A title is required.");
          return;
        }
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        const position = submitter?.value === "bottom" ? "bottom" : "top";
        startTransition(async () => {
          const result = await onSubmit(
            { title, notes, priority, syllabusTopic: syllabusTopic || null },
            positions ? position : undefined,
          );
          if (result.ok) onDone();
          else setError(result.error);
        });
      }}
    >
      <label className="block space-y-1">
        <span className="text-sm font-medium">Topic</span>
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Approach to hyponatraemia"
          className={inputClass}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <label className="block space-y-1">
          <span className="text-sm font-medium">Priority</span>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as Priority)}
            className={inputClass}
          >
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {capitalise(p)}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Part II syllabus topic (optional)</span>
          <select
            value={syllabusTopic}
            onChange={(e) => setSyllabusTopic(e.target.value)}
            className={inputClass}
          >
            <option value="">None</option>
            {syllabusTopics.map((t) => (
              <option key={t.slug} value={t.slug}>
                {t.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block space-y-1">
        <span className="text-sm font-medium">Notes</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={5}
          placeholder="What to cover, weak spots, resources…"
          className={inputClass}
        />
      </label>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <div className="flex gap-2">
        {positions ? (
          <>
            <button type="submit" value="top" disabled={pending} className={primaryButtonClass}>
              Add to top
            </button>
            <button type="submit" value="bottom" disabled={pending} className={primaryButtonClass}>
              Add to bottom
            </button>
          </>
        ) : (
          <button type="submit" disabled={pending} className={primaryButtonClass}>
            {pending ? "Saving…" : "Save"}
          </button>
        )}
        <button type="button" onClick={onDone} className={buttonClass}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
