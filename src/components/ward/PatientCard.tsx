"use client";

import { useState, type FormEvent } from "react";
import { addWork, deleteWork, setWorkDone, setWorkPlan, setWorkTiming } from "@/lib/ward/client";
import { DATE_INPUT_CLASS, DueDate, DueInput } from "@/components/DueDate";
import { cleanPlan, today, tomorrow, validDay, type Repeat } from "@/lib/due";
import { inFilter, patientName, TIMINGS, WORK_KINDS, type LeftHow, type ListId, type Patient, type Timing, type WorkFilter, type WorkItem, type WorkKind } from "@/lib/ward/types";

export const linkButton = "text-xs font-medium text-zinc-500 hover:text-teal-700 hover:underline dark:text-zinc-400 dark:hover:text-teal-300";

export function PatientCard({
  list,
  patient: p,
  filter,
  startAdding,
  onEdit,
  onSticker,
  onPictures,
  onMove,
  onLeave,
}: {
  list: ListId;
  patient: Patient;
  /** Show only this work. */
  filter: WorkFilter;
  startAdding: boolean;
  onEdit: () => void;
  onSticker: () => void;
  onPictures: () => void;
  /** Move to another list; not given when there is no other. */
  onMove?: () => void;
  onLeave: (how: LeftHow) => void;
}) {
  const [adding, setAdding] = useState(startAdding);
  const work = p.work.filter((w) => inFilter(w, filter));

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
        <PictureButtons patient={p} onSticker={onSticker} onPictures={onPictures} />
      </div>

      {/* Sorted: still to do, then done. */}
      {work.length > 0 && <WorkList list={list} patient={p} items={work} />}
      {adding && <AddWork list={list} patientId={p.id} initialKind={filter.kind ?? "bloods"} initialDue={filter.day === "today" ? today() : tomorrow()} onClose={() => setAdding(false)} />}

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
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
        <button type="button" onClick={() => onLeave("discharged")} className={linkButton}>
          Discharge
        </button>
        <button type="button" onClick={() => onLeave("demised")} className={linkButton}>
          Demised
        </button>
      </div>
    </article>
  );
}

/** How much done work a card shows at first: work that repeats adds up. */
const DONE_SHOWN = 5;

/** Work still to do, then what's done (`items` is sorted that way). */
export function WorkList({ list, patient, items }: { list: ListId; patient: Patient; items: WorkItem[] }) {
  const [showAll, setShowAll] = useState(false);
  const limit = items.filter((w) => !w.doneAt).length + DONE_SHOWN;
  const hidden = showAll ? 0 : Math.max(0, items.length - limit);
  return (
    <>
      <ul className="mt-2 space-y-0.5">
        {items.slice(0, items.length - hidden).map((w) => {
          const kind = WORK_KINDS.find((k) => k.kind === w.kind);
          return (
            <li key={w.id} className="flex items-start gap-1">
              <div className="min-w-0 flex-1">
                <label className="flex cursor-pointer items-start gap-2 rounded py-1 text-sm">
                  <input
                    type="checkbox"
                    checked={!!w.doneAt}
                    onChange={(e) => setWorkDone(list, patient, w, e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-teal-600"
                  />
                  <span role="img" aria-label={kind?.label} title={kind?.label}>
                    {kind?.icon}
                  </span>
                  <span className={`min-w-0 break-words ${w.doneAt ? "text-zinc-400 line-through dark:text-zinc-500" : ""}`}>{w.text}</span>
                  {w.doneAt && w.doneBy && <span className="shrink-0 text-xs leading-5 text-zinc-500">{w.doneBy}</span>}
                </label>
                {w.kind === "procedure" && <TimingPill item={w} onChange={(timing) => setWorkTiming(list, patient.id, w.id, timing)} />}
              </div>
              <DueDate
                plan={{ due: w.due ?? null, repeat: w.repeat ?? null }}
                what={w.text}
                done={!!w.doneAt}
                onChange={(plan) => setWorkPlan(list, patient.id, w.id, plan)}
              />
              <button
                type="button"
                onClick={() => deleteWork(list, patient.id, w.id)}
                aria-label={`Delete ${w.text}`}
                className="rounded px-1.5 py-1 text-xs text-zinc-400 hover:bg-zinc-100 hover:text-rose-600 dark:hover:bg-zinc-800"
              >
                ✕
              </button>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <button type="button" onClick={() => setShowAll(true)} className={linkButton}>
          Show {hidden} more done
        </button>
      )}
    </>
  );
}

/** Opens the patient's sticker, and their other pictures. */
export function PictureButtons({ patient, onSticker, onPictures }: { patient: Patient; onSticker: () => void; onPictures: () => void }) {
  const button = "rounded-md bg-zinc-100 px-2 py-1 text-xs font-medium hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700";
  const count = patient.pictures.length;
  return (
    <div className="flex shrink-0 gap-1">
      {patient.stickerAt && (
        <button type="button" onClick={onSticker} className={button}>
          🏷️ Sticker
        </button>
      )}
      <button type="button" onClick={onPictures} aria-label={count ? `Pictures (${count})` : "Add pictures"} title="Pictures" className={button}>
        📷{count > 0 && ` ${count}`}
      </button>
    </div>
  );
}

const TimingOptions = () =>
  TIMINGS.map((t) => (
    <option key={t.timing} value={t.timing}>
      {t.label}
    </option>
  ));

const TIMING_TONE: Record<Timing, string> = {
  emergency: "bg-rose-600 text-white",
  morning: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  anytime: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300",
};

/** When a procedure has to happen, to see and change on the card. */
function TimingPill({ item, onChange }: { item: WorkItem; onChange: (timing: Timing) => void }) {
  const timing = item.timing ?? "anytime";
  if (item.doneAt) return null;
  return (
    <select
      value={timing}
      onChange={(e) => onChange(e.target.value as Timing)}
      aria-label={`When to do ${item.text}`}
      className={`mb-1 ml-6 max-w-full cursor-pointer rounded-full px-2 py-0.5 text-xs font-medium ${TIMING_TONE[timing]}`}
    >
      <TimingOptions />
    </select>
  );
}

export function KindPicker({ kind, onChange }: { kind: WorkKind; onChange: (kind: WorkKind) => void }) {
  return (
    <div role="radiogroup" aria-label="Type of work" className="flex flex-wrap gap-1">
      {WORK_KINDS.map((k) => (
        <button
          key={k.kind}
          type="button"
          role="radio"
          aria-checked={kind === k.kind}
          onClick={() => onChange(k.kind)}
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
  );
}

export function TimingSelect({ timing, onChange }: { timing: Timing; onChange: (timing: Timing) => void }) {
  return (
    <select value={timing} onChange={(e) => onChange(e.target.value as Timing)} aria-label="When" className={`w-full ${DATE_INPUT_CLASS}`}>
      <TimingOptions />
    </select>
  );
}

/** Stays open after each item, to type in several. */
export function AddWork({ list, patientId, initialKind, initialDue, onClose }: { list: ListId; patientId: string; initialKind: WorkKind; initialDue: string; onClose: () => void }) {
  const [kind, setKind] = useState<WorkKind>(initialKind);
  const [text, setText] = useState("");
  const [due, setDue] = useState(initialDue);
  const [repeat, setRepeat] = useState<Repeat | null>(null);
  const [timing, setTiming] = useState<Timing>("anytime");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    addWork(list, patientId, kind, text, cleanPlan({ due: validDay(due) ? due : null, repeat }), kind === "procedure" ? timing : null);
    setText("");
    setDue(initialDue);
    setRepeat(null);
    setTiming("anytime");
  };
  return (
    <form onSubmit={submit} autoComplete="off" className="mt-3 space-y-2 rounded-md bg-zinc-50 p-2 dark:bg-zinc-950">
      <KindPicker kind={kind} onChange={setKind} />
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
      {kind === "procedure" && (
        <TimingSelect timing={timing} onChange={setTiming} />
      )}
      <DueInput due={due} repeat={repeat} onDue={setDue} onRepeat={setRepeat} />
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
