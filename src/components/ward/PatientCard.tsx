"use client";

import { useState, type FormEvent } from "react";
import { addWork, deleteWork, setDischarged, setWorkDone, setWorkDue } from "@/lib/ward/client";
import { DueDate, DueInput } from "@/components/DueDate";
import { validDay } from "@/lib/due";
import { patientName, WORK_KINDS, type ListId, type Patient, type WorkItem, type WorkKind } from "@/lib/ward/types";

const linkButton = "text-xs font-medium text-zinc-500 hover:text-teal-700 hover:underline dark:text-zinc-400 dark:hover:text-teal-300";

export function PatientCard({
  list,
  patient: p,
  filter,
  startAdding,
  onEdit,
  onSticker,
  onMove,
}: {
  list: ListId;
  patient: Patient;
  /** Show only this kind of work. */
  filter: WorkKind | null;
  startAdding: boolean;
  onEdit: () => void;
  onSticker: () => void;
  /** Move to another list; not given when there is no other. */
  onMove?: () => void;
}) {
  const [adding, setAdding] = useState(startAdding);
  const work = filter ? p.work.filter((w) => w.kind === filter) : p.work;
  const todo = work.filter((w) => !w.doneAt);
  const done = work.filter((w) => w.doneAt);

  return (
    <article
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", p.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className="rounded-lg border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="break-words font-semibold leading-snug">{patientName(p)}</h3>
          {p.folderNumber && <p className="break-words text-sm tabular-nums text-zinc-500 dark:text-zinc-400">{p.folderNumber}</p>}
        </div>
        {p.stickerAt && (
          <button
            type="button"
            onClick={onSticker}
            className="shrink-0 rounded-md bg-zinc-100 px-2 py-1 text-xs font-medium hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700"
          >
            🏷️ Sticker
          </button>
        )}
      </div>

      {todo.length > 0 && <WorkList list={list} patientId={p.id} items={todo} />}
      {done.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs font-medium text-zinc-500 dark:text-zinc-400">Done ({done.length})</summary>
          <WorkList list={list} patientId={p.id} items={done} />
        </details>
      )}
      {adding && <AddWork list={list} patientId={p.id} initialKind={filter ?? "bloods"} onClose={() => setAdding(false)} />}

      <div className="mt-3 flex items-center gap-3">
        {!adding && (
          <button type="button" onClick={() => setAdding(true)} className="whitespace-nowrap text-sm font-medium text-teal-700 hover:underline dark:text-teal-300">
            ＋ Add work
          </button>
        )}
        <span className="flex-1" />
        <button type="button" onClick={onEdit} className={linkButton}>
          Edit
        </button>
        {onMove && (
          <button type="button" onClick={onMove} className={linkButton} title="Move to another list, e.g. a firm's">
            Move
          </button>
        )}
        <button type="button" onClick={() => setDischarged(list, p.id, true)} className={linkButton} title="Take off the board. You can put them back from Discharged.">
          Discharge
        </button>
      </div>
    </article>
  );
}

function WorkList({ list, patientId, items }: { list: ListId; patientId: string; items: WorkItem[] }) {
  return (
    <ul className="mt-2 space-y-0.5">
      {items.map((w) => {
        const kind = WORK_KINDS.find((k) => k.kind === w.kind);
        return (
          <li key={w.id} className="flex items-start gap-1">
            <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 rounded py-1 text-sm">
              <input
                type="checkbox"
                checked={!!w.doneAt}
                onChange={(e) => setWorkDone(list, patientId, w.id, e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-teal-600"
              />
              <span role="img" aria-label={kind?.label} title={kind?.label}>
                {kind?.icon}
              </span>
              <span className={`min-w-0 break-words ${w.doneAt ? "text-zinc-400 line-through dark:text-zinc-500" : ""}`}>{w.text}</span>
              {w.doneAt && w.doneBy && <span className="shrink-0 text-xs leading-5 text-zinc-500">{w.doneBy}</span>}
            </label>
            <DueDate due={w.due ?? null} what={w.text} done={!!w.doneAt} onChange={(due) => setWorkDue(list, patientId, w.id, due)} />
            <button
              type="button"
              onClick={() => deleteWork(list, patientId, w.id)}
              aria-label={`Delete ${w.text}`}
              className="rounded px-1.5 py-1 text-xs text-zinc-400 hover:bg-zinc-100 hover:text-rose-600 dark:hover:bg-zinc-800"
            >
              ✕
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Stays open after each item, to type in several. */
function AddWork({ list, patientId, initialKind, onClose }: { list: ListId; patientId: string; initialKind: WorkKind; onClose: () => void }) {
  const [kind, setKind] = useState<WorkKind>(initialKind);
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    addWork(list, patientId, kind, text, validDay(due) ? due : null);
    setText("");
    setDue("");
  };
  return (
    <form onSubmit={submit} autoComplete="off" className="mt-3 space-y-2 rounded-md bg-zinc-50 p-2 dark:bg-zinc-950">
      <div role="radiogroup" aria-label="Type of work" className="flex flex-wrap gap-1">
        {WORK_KINDS.map((k) => (
          <button
            key={k.kind}
            type="button"
            role="radio"
            aria-checked={kind === k.kind}
            onClick={() => setKind(k.kind)}
            className={`rounded-full border px-2 py-0.5 text-xs ${
              kind === k.kind
                ? "border-teal-600 bg-teal-50 font-medium text-teal-900 dark:border-teal-400 dark:bg-teal-950 dark:text-teal-100"
                : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
            }`}
          >
            {k.icon} {k.label}
          </button>
        ))}
      </div>
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={500}
        aria-label="What needs to be done"
        placeholder={WORK_KINDS.find((k) => k.kind === kind)?.placeholder}
        // text-base on phones: iOS zooms the page into any smaller input.
        className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-base outline-none focus:border-teal-500 sm:text-sm dark:border-zinc-700 dark:bg-zinc-900"
      />
      <DueInput value={due} onChange={setDue} />
      <div className="flex gap-2">
        <button type="submit" disabled={!text.trim()} className="rounded-md bg-teal-600 px-3 py-1 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50">
          Add
        </button>
        <button type="button" onClick={onClose} className="rounded-md px-3 py-1 text-sm text-zinc-600 hover:bg-zinc-200 dark:text-zinc-300 dark:hover:bg-zinc-800">
          Close
        </button>
      </div>
    </form>
  );
}
