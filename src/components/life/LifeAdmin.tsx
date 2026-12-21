"use client";

import { useState, type FormEvent } from "react";
import { DueDate, DueInput } from "@/components/DueDate";
import { cleanPlan, validDay, type Repeat } from "@/lib/due";
import { addLifeItem, deleteLifeItem, MAX_DEPTH, setLifeDone, updateLifeItem, useLifeItems, type LifeItem } from "@/lib/life/client";

// text-base on phones: iOS zooms the page into any smaller input.
const textInput =
  "w-full min-w-0 rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-base outline-none focus:border-teal-500 sm:text-sm dark:border-zinc-700 dark:bg-zinc-900";
const smallButton = "rounded px-1.5 py-1 text-xs text-zinc-500 hover:bg-zinc-100 hover:text-teal-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-teal-300";

/** Life Admin: your own to-do list. Only you see it. AuthGate only opens it to people who have the module. */
export function LifeAdmin() {
  const { data, error } = useLifeItems();
  if (error) return <p className="text-sm text-rose-600 dark:text-rose-400">Couldn&apos;t load your list: {error}</p>;
  if (!data) return <p className="text-sm text-zinc-500">Loading…</p>;
  const todo = data.filter((i) => !i.doneAt);
  const done = data.filter((i) => i.doneAt);
  return (
    <div className="max-w-2xl space-y-4">
      {/* The header already shows this title. */}
      <h1 className="sr-only">Life Admin</h1>
      <AddItem parentId={null} placeholder="e.g. Shopping at Woolies" />
      {todo.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          Nothing to do. Add something, and give it its own list with ＋ List.
        </p>
      ) : (
        <ul className="space-y-2">
          {todo.map((i) => (
            <li key={i.id} className="rounded-lg border border-zinc-200 bg-white px-3 py-2 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <Item item={i} depth={1} all={data} />
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium text-zinc-600 dark:text-zinc-300">Done ({done.length})</summary>
          <ul className="mt-2 space-y-1 px-3">
            {done.map((i) => (
              <li key={i.id}>
                <Item item={i} depth={1} all={data} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Item({ item, depth, all }: { item: LifeItem; depth: number; all: LifeItem[] }) {
  const [open, setOpen] = useState(true);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const left = item.items.filter((i) => !i.doneAt).length;
  const hasList = item.items.length > 0;

  return (
    <>
      <div className="flex flex-wrap items-start gap-x-1">
        {editing ? (
          <EditText item={item} onClose={() => setEditing(false)} />
        ) : (
          <label className="flex min-w-32 flex-1 cursor-pointer items-start gap-2 py-1 text-sm">
            <input
              type="checkbox"
              checked={!!item.doneAt}
              onChange={(e) => setLifeDone(item, e.target.checked, all)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-teal-600"
            />
            <span className={`min-w-0 break-words ${item.doneAt ? "text-zinc-400 line-through dark:text-zinc-500" : depth === 1 ? "font-medium" : ""}`}>
              {item.text}
            </span>
          </label>
        )}
        <span className="ml-auto flex shrink-0 items-start">
          <DueDate
            plan={{ due: item.due, repeat: item.repeat ?? null }}
            what={item.text}
            done={!!item.doneAt}
            onChange={(plan) => updateLifeItem(item.id, { plan })}
          />
          {hasList && (
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`List of ${item.text}`} className={`${smallButton} tabular-nums`}>
              {left} left {open ? "▾" : "▸"}
            </button>
          )}
          {depth < MAX_DEPTH && !item.doneAt && (
            <button
              type="button"
              onClick={() => {
                setAdding(true);
                setOpen(true);
              }}
              aria-label={`Add to the list of ${item.text}`}
              className={smallButton}
            >
              ＋ List
            </button>
          )}
          <button type="button" onClick={() => setEditing(true)} aria-label={`Edit ${item.text}`} className={smallButton}>
            Edit
          </button>
          <button
            type="button"
            onClick={() => {
              if (!hasList || confirm(`Delete ${item.text} and everything in its list?`)) deleteLifeItem(item);
            }}
            aria-label={`Delete ${item.text}`}
            className={`${smallButton} hover:text-rose-600`}
          >
            ✕
          </button>
        </span>
      </div>
      {open && (hasList || adding) && (
        <div className="mb-1 ml-2 border-l border-zinc-200 pl-3 dark:border-zinc-800">
          <ul>
            {item.items.map((i) => (
              <li key={i.id}>
                <Item item={i} depth={depth + 1} all={all} />
              </li>
            ))}
          </ul>
          {adding && <AddItem parentId={item.id} placeholder={`Add to ${item.text}`} onClose={() => setAdding(false)} />}
        </div>
      )}
    </>
  );
}

function EditText({ item, onClose }: { item: LifeItem; onClose: () => void }) {
  const [text, setText] = useState(item.text);
  const save = () => {
    if (text.trim() && text.trim() !== item.text) updateLifeItem(item.id, { text });
    onClose();
  };
  return (
    <input
      autoFocus
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") save();
        if (e.key === "Escape") onClose();
      }}
      maxLength={500}
      aria-label="Item"
      className={`${textInput} flex-1`}
    />
  );
}

/** Stays open after each item, to type in several. With onClose, it's the form inside an item's list. */
function AddItem({ parentId, placeholder, onClose }: { parentId: string | null; placeholder: string; onClose?: () => void }) {
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const [repeat, setRepeat] = useState<Repeat | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    addLifeItem(text, cleanPlan(validDay(due) ? due : null, repeat), parentId);
    setText("");
    setDue("");
    setRepeat(null);
  };
  return (
    <form onSubmit={submit} autoComplete="off" className="flex flex-wrap items-start gap-2 py-1">
      <div className="min-w-40 flex-1">
        <input
          autoFocus={!!onClose}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          aria-label={parentId ? "Add to this list" : "Add to life admin"}
          placeholder={placeholder}
          className={textInput}
        />
      </div>
      <DueInput due={due} repeat={repeat} onDue={setDue} onRepeat={setRepeat} />
      <button type="submit" disabled={!text.trim()} className="rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50">
        Add
      </button>
      {onClose && (
        <button type="button" onClick={onClose} className="rounded-md px-2 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">
          Close
        </button>
      )}
    </form>
  );
}
