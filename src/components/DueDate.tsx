"use client";

import { useState } from "react";
import { cleanPlan, describeDue, REPEATS, validDay, type Plan, type Repeat } from "@/lib/due";

export const DUE_TONE = {
  late: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
  today: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  later: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300",
};

// text-base on phones: iOS zooms the page into any smaller input.
export const DATE_INPUT_CLASS =
  "rounded-md border border-zinc-300 bg-white px-2 py-1 text-base outline-none focus:border-teal-500 sm:text-sm dark:border-zinc-700 dark:bg-zinc-900 dark:[color-scheme:dark]";

function RepeatSelect({ value, label, onChange }: { value: Repeat | null; label?: string; onChange: (repeat: Repeat | null) => void }) {
  return (
    <select value={value ?? ""} onChange={(e) => onChange((e.target.value || null) as Repeat | null)} aria-label={label} className={DATE_INPUT_CLASS}>
      <option value="">Doesn&apos;t repeat</option>
      {REPEATS.map((r) => (
        <option key={r.repeat} value={r.repeat}>
          {r.label}
        </option>
      ))}
    </select>
  );
}

/** An item's due date as a chip, with how often it repeats below it; click to change them. */
export function DueDate({ plan, what, done, canRepeat = true, label: name, onChange }: { plan: Plan; what: string; done?: boolean; canRepeat?: boolean; /** Beside the calendar, while there's no date. */ label?: string; onChange: (plan: Plan) => void }) {
  const [editing, setEditing] = useState(false);
  // Goes up when choosing a repeat fills in today's date, to show it in the date input.
  const [filled, setFilled] = useState(0);
  const { due, repeat } = plan;
  if (editing) {
    return (
      <span
        className="flex shrink-0 flex-col items-end gap-1"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setEditing(false);
        }}
        onKeyDown={(e) => {
          // Not the dialog it's in as well.
          if (e.key === "Escape") e.preventDefault();
          if (e.key === "Enter" || e.key === "Escape") setEditing(false);
        }}
      >
        <input
          key={filled}
          type="date"
          autoFocus
          defaultValue={due ?? ""}
          onChange={(e) => validDay(e.target.value) && onChange({ due: e.target.value, repeat })}
          aria-label={`Due date of ${what}`}
          className={DATE_INPUT_CLASS}
        />
        {canRepeat && (
          <RepeatSelect
            value={repeat}
            label={`How often ${what} repeats`}
            onChange={(next) => {
              onChange(cleanPlan(due, next));
              if (!due) setFilled(filled + 1);
            }}
          />
        )}
        <span className="flex gap-1">
          {due && (
            <button
              type="button"
              onClick={() => {
                onChange({ due: null, repeat: null });
                setEditing(false);
              }}
              className="rounded px-1.5 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Clear
            </button>
          )}
          <button type="button" onClick={() => setEditing(false)} className="rounded px-1.5 py-1 text-xs font-medium text-teal-700 hover:bg-zinc-100 dark:text-teal-300 dark:hover:bg-zinc-800">
            OK
          </button>
        </span>
      </span>
    );
  }
  if (!due) {
    return done ? null : (
      <button
        type="button"
        onClick={() => setEditing(true)}
        aria-label={`Set a due date for ${what}`}
        title={canRepeat ? "Set a due date, or make it repeat" : "Set a due date"}
        className="shrink-0 rounded px-1.5 py-1 text-xs opacity-50 hover:bg-zinc-100 hover:opacity-100 dark:hover:bg-zinc-800"
      >
        📅{name && ` ${name}`}
      </button>
    );
  }
  const { label, when } = describeDue(due);
  const chip = `mt-0.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${DUE_TONE[done ? "later" : when]}`;
  // What's done keeps its day; its next turn is an item of its own.
  if (done) return <span className={`shrink-0 ${chip}`}>{label}</span>;
  const repeats = REPEATS.find((r) => r.repeat === repeat)?.label.toLowerCase();
  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      aria-label={`${what} is due ${label}${when === "late" ? " (overdue)" : ""}${repeats ? `, repeats ${repeats}` : ""}. Change this`}
      title={when === "late" ? "Overdue" : "Due"}
      className="flex shrink-0 flex-col items-end"
    >
      <span className={chip}>{label}</span>
      {repeats && <span className="whitespace-nowrap px-1 pt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">↻ {repeats}</span>}
    </button>
  );
}

/** The optional due date in an "add" form, with how often it repeats below it. */
export function DueInput({
  due,
  repeat,
  onDue,
  onRepeat,
}: {
  due: string;
  repeat: Repeat | null;
  onDue: (due: string) => void;
  onRepeat: (repeat: Repeat | null) => void;
}) {
  return (
    <div className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1 text-sm text-zinc-600 dark:text-zinc-400">
      <label className="contents">
        Due
        <input type="date" value={due} onChange={(e) => onDue(e.target.value)} className={DATE_INPUT_CLASS} />
      </label>
      <label className="contents">
        Repeat
        <RepeatSelect value={repeat} label="Repeat" onChange={onRepeat} />
      </label>
    </div>
  );
}
