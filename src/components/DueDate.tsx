"use client";

import { useRef, useState } from "react";
import { cleanPlan, describeDue, formatTimes, REPEATS, validDay, type Plan, type Repeat, type Times } from "@/lib/due";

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

/** From and to, both optional. `what`: whose times they are, for a screen reader. */
function TimeInputs({ times, what, onChange }: { times: Times; what?: string; onChange: (times: Times) => void }) {
  const input = (name: "timeFrom" | "timeTo", label: string) => (
    <input
      type="time"
      value={times[name] ?? ""}
      onChange={(e) => onChange({ [name]: e.target.value || null })}
      aria-label={what ? `${label} time of ${what}` : `${label} time`}
      className={`min-w-0 flex-1 ${DATE_INPUT_CLASS}`}
    />
  );
  return (
    <span className="flex max-w-full items-center gap-1 text-sm text-zinc-600 dark:text-zinc-400">
      {input("timeFrom", "From")}
      to
      {input("timeTo", "To")}
    </span>
  );
}

/** An item's due date as a chip, with its time and how often it repeats; click to change them. */
export function DueDate({ plan, what, done, canRepeat = true, hasTimes = false, label: name, onChange }: { plan: Plan; what: string; done?: boolean; canRepeat?: boolean; hasTimes?: boolean; /** Beside the calendar, while there's no date. */ label?: string; onChange: (plan: Plan) => void }) {
  const [editing, setEditing] = useState(false);
  // The times as typed: the saved ones come back a moment later, which would get in the way of typing.
  const [times, setTimes] = useState<Times>({});
  const dateInput = useRef<HTMLInputElement>(null);
  const { due, repeat } = plan;
  const edit = () => {
    if (hasTimes) setTimes({ timeFrom: plan.timeFrom, timeTo: plan.timeTo });
    setEditing(true);
  };
  if (editing) {
    // Choosing a repeat or a time can fill in today's date: show it.
    const change = (changes: Partial<Plan>) => {
      const next = cleanPlan({ ...plan, ...times, ...changes });
      if (!due && next.due && dateInput.current) dateInput.current.value = next.due;
      onChange(next);
    };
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
          ref={dateInput}
          type="date"
          autoFocus
          defaultValue={due ?? ""}
          onChange={(e) => validDay(e.target.value) && change({ due: e.target.value })}
          aria-label={`Due date of ${what}`}
          className={DATE_INPUT_CLASS}
        />
        {hasTimes && (
          <TimeInputs
            times={times}
            what={what}
            onChange={(changes) => {
              setTimes({ ...times, ...changes });
              change(changes);
            }}
          />
        )}
        {canRepeat && <RepeatSelect value={repeat} label={`How often ${what} repeats`} onChange={(next) => change({ repeat: next })} />}
        <span className="flex gap-1">
          {due && (
            <button
              type="button"
              onClick={() => {
                onChange({ due: null, repeat: null, ...(hasTimes ? { timeFrom: null, timeTo: null } : {}) });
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
        onClick={edit}
        aria-label={`Set a due date for ${what}`}
        title={`Set a due date${hasTimes ? " and time" : ""}${canRepeat ? ", or make it repeat" : ""}`}
        className="shrink-0 rounded px-1.5 py-1 text-xs opacity-50 hover:bg-zinc-100 hover:opacity-100 dark:hover:bg-zinc-800"
      >
        📅{name && ` ${name}`}
      </button>
    );
  }
  const { label: day, when } = describeDue(due);
  const time = hasTimes ? formatTimes(plan) : "";
  const label = time ? `${day}, ${time}` : day;
  const chip = `mt-0.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${DUE_TONE[done ? "later" : when]}`;
  // What's done keeps its day; its next turn is an item of its own.
  if (done) return <span className={`shrink-0 ${chip}`}>{label}</span>;
  const repeats = REPEATS.find((r) => r.repeat === repeat)?.label.toLowerCase();
  return (
    <button
      type="button"
      onClick={edit}
      aria-label={`${what} is due ${label}${when === "late" ? " (overdue)" : ""}${repeats ? `, repeats ${repeats}` : ""}. Change this`}
      title={when === "late" ? "Overdue" : "Due"}
      className="flex shrink-0 flex-col items-end"
    >
      <span className={chip}>{label}</span>
      {repeats && <span className="whitespace-nowrap px-1 pt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">↻ {repeats}</span>}
    </button>
  );
}

/** The optional due date in an "add" form, with its time (if there's an `onTimes`) and how often it repeats below it. */
export function DueInput({
  due,
  repeat,
  onDue,
  onRepeat,
  times = {},
  onTimes,
}: {
  due: string;
  repeat: Repeat | null;
  onDue: (due: string) => void;
  onRepeat: (repeat: Repeat | null) => void;
  times?: Times;
  onTimes?: (times: Times) => void;
}) {
  return (
    <div className="grid max-w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1 text-sm text-zinc-600 dark:text-zinc-400">
      <label className="contents">
        Due
        <input type="date" value={due} onChange={(e) => onDue(e.target.value)} className={DATE_INPUT_CLASS} />
      </label>
      {onTimes && (
        <div className="contents">
          Time
          <TimeInputs times={times} onChange={(changes) => onTimes({ ...times, ...changes })} />
        </div>
      )}
      <label className="contents">
        Repeat
        <RepeatSelect value={repeat} label="Repeat" onChange={onRepeat} />
      </label>
    </div>
  );
}
