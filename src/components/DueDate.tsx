"use client";

import { useState } from "react";
import { describeDue, validDay } from "@/lib/due";

const TONE = {
  late: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
  today: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  later: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300",
};

// text-base on phones: iOS zooms the page into any smaller input.
export const DATE_INPUT_CLASS =
  "rounded-md border border-zinc-300 bg-white px-2 py-1 text-base outline-none focus:border-teal-500 sm:text-sm dark:border-zinc-700 dark:bg-zinc-900 dark:[color-scheme:dark]";

/** An item's due date as a chip; click it to change or clear it. */
export function DueDate({ due, what, done, onChange }: { due: string | null; what: string; done?: boolean; onChange: (due: string | null) => void }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <span
        className="flex shrink-0 items-center gap-1"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setEditing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "Escape") setEditing(false);
        }}
      >
        <input
          type="date"
          autoFocus
          defaultValue={due ?? ""}
          onChange={(e) => validDay(e.target.value) && onChange(e.target.value)}
          aria-label={`Due date of ${what}`}
          className={DATE_INPUT_CLASS}
        />
        {due && (
          <button
            type="button"
            onClick={() => {
              onChange(null);
              setEditing(false);
            }}
            className="rounded px-1.5 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            Clear
          </button>
        )}
      </span>
    );
  }
  if (!due) {
    return done ? null : (
      <button
        type="button"
        onClick={() => setEditing(true)}
        aria-label={`Set a due date for ${what}`}
        title="Set a due date"
        className="shrink-0 rounded px-1.5 py-1 text-xs opacity-50 hover:bg-zinc-100 hover:opacity-100 dark:hover:bg-zinc-800"
      >
        📅
      </button>
    );
  }
  const { label, when } = describeDue(due);
  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      aria-label={`${what} is due ${label}${when === "late" ? " (overdue)" : ""}. Change the date`}
      title={when === "late" && !done ? "Overdue" : "Due"}
      className={`mt-0.5 shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TONE[done ? "later" : when]}`}
    >
      {label}
    </button>
  );
}

/** The optional due date in an "add" form. */
export function DueInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
      Due
      <input type="date" value={value} onChange={(e) => onChange(e.target.value)} className={DATE_INPUT_CLASS} />
    </label>
  );
}
