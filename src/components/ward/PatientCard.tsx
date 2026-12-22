"use client";

import { useState, type FormEvent } from "react";
import { addWork, changeWorkDone, deleteWork, setWorkDone, setWorkLevel, setWorkPlan, setWorkTiming } from "@/lib/ward/client";
import { DATE_INPUT_CLASS, DueDate, DueInput } from "@/components/DueDate";
import { cleanPlan, today, tomorrow, validDay, type Repeat } from "@/lib/due";
import { inFilter, LEVELS, patientName, TIMINGS, toNewWork, WORK_KINDS, type LeftHow, type Level, type ListId, type Patient, type Timing, type WorkFilter, type WorkItem, type WorkKind } from "@/lib/ward/types";
import { DoneLine } from "./DoneLine";
import { TeamLine } from "./TeamDialog";

export const linkButton = "text-xs font-medium text-zinc-500 hover:text-teal-700 hover:underline dark:text-zinc-400 dark:hover:text-teal-300";

export function PatientCard({
  list,
  patient: p,
  filter,
  startAdding,
  onEdit,
  onSticker,
  onPictures,
  onTeam,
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
  /** Change who's seeing them. */
  onTeam: () => void;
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

      <TeamLine team={p.team} onChange={onTeam} />

      {/* Sorted: still to do, then done. */}
      {work.length > 0 && <WorkList list={list} patient={p} items={work} />}
      {adding && <AddWork list={list} patientId={p.id} initialKind={filter.kind ?? "bloods"} initialLevel={filter.level} initialDue={filter.day === "today" ? today() : tomorrow()} onClose={() => setAdding(false)} />}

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
                </label>
                <DoneLine list={list} patient={patient} what={w.text} record={w} onChange={(change) => changeWorkDone(list, patient.id, w, change)} />
                {!w.doneAt && (
                  <div className="mb-1 ml-6 flex flex-wrap gap-1">
                    {w.kind === "procedure" && <TimingPill item={w} onChange={(timing) => setWorkTiming(list, patient.id, w.id, timing)} />}
                    <LevelPill item={w} onChange={(level) => setWorkLevel(list, patient.id, w.id, level)} />
                  </div>
                )}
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
  return (
    <select
      value={timing}
      onChange={(e) => onChange(e.target.value as Timing)}
      aria-label={`When to do ${item.text}`}
      className={`max-w-full cursor-pointer rounded-full px-2 py-0.5 text-xs font-medium ${TIMING_TONE[timing]}`}
    >
      <TimingOptions />
    </select>
  );
}

const LevelOptions = () => (
  <>
    <option value="">For anyone</option>
    {LEVELS.map((l) => (
      <option key={l.level} value={l.level}>
        For {l.label.toLowerCase()}
      </option>
    ))}
  </>
);

/** Who should do it, to see and change on the card. */
function LevelPill({ item, onChange }: { item: WorkItem; onChange: (level: Level | null) => void }) {
  return (
    <select
      value={item.level ?? ""}
      onChange={(e) => onChange((e.target.value || null) as Level | null)}
      aria-label={`Who should do ${item.text}`}
      className={`max-w-full cursor-pointer rounded-full px-2 py-0.5 text-xs font-medium ${
        item.level ? "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200" : TIMING_TONE.anytime
      }`}
    >
      <LevelOptions />
    </select>
  );
}

export function LevelSelect({ level, onChange }: { level: Level | null; onChange: (level: Level | null) => void }) {
  return (
    <select value={level ?? ""} onChange={(e) => onChange((e.target.value || null) as Level | null)} aria-label="Who should do it" className={`w-full ${DATE_INPUT_CLASS}`}>
      <LevelOptions />
    </select>
  );
}

export function KindPicker({ kind, kinds = WORK_KINDS, onChange }: { kind: WorkKind; kinds?: typeof WORK_KINDS; onChange: (kind: WorkKind) => void }) {
  return (
    <div role="radiogroup" aria-label="Type of work" className="flex flex-wrap gap-1">
      {kinds.map((k) => (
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

/** Boxes for the most common work of this kind. */
export function CommonWork({ kind, ticked, onChange }: { kind: WorkKind; ticked: string[]; onChange: (ticked: string[]) => void }) {
  const { label, common = [] } = WORK_KINDS.find((k) => k.kind === kind) ?? {};
  if (common.length === 0) return null;
  return (
    <div role="group" aria-label={`Common: ${label}`} className="flex flex-wrap gap-x-4 gap-y-1">
      {common.map((what) => (
        <label key={what} className="flex cursor-pointer items-center gap-1.5 py-1 text-sm">
          <input
            type="checkbox"
            checked={ticked.includes(what)}
            // In the order of the boxes, whatever the order you tick them in.
            onChange={(e) => onChange(common.filter((c) => (c === what ? e.target.checked : ticked.includes(c))))}
            className="h-4 w-4 accent-teal-600"
          />
          {what}
        </label>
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
export function AddWork({ list, patientId, initialKind, initialLevel, initialDue, onClose }: { list: ListId; patientId: string; initialKind: WorkKind; initialLevel: Level | null; initialDue: string; onClose: () => void }) {
  const [kind, setKind] = useState<WorkKind>(initialKind);
  const [ticked, setTicked] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [due, setDue] = useState(initialDue);
  const [repeat, setRepeat] = useState<Repeat | null>(null);
  const [timing, setTiming] = useState<Timing>("anytime");
  const [level, setLevel] = useState<Level | null>(initialLevel);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const work = toNewWork(ticked, { kind, text, timing: kind === "procedure" ? timing : null, level });
    if (work.length === 0) return;
    addWork(list, patientId, work, cleanPlan({ due: validDay(due) ? due : null, repeat }));
    setTicked([]);
    setText("");
    setDue(initialDue);
    setRepeat(null);
    setTiming("anytime");
    setLevel(initialLevel);
  };
  return (
    <form onSubmit={submit} autoComplete="off" className="mt-3 space-y-2 rounded-md bg-zinc-50 p-2 dark:bg-zinc-950">
      <KindPicker
        kind={kind}
        onChange={(next) => {
          setKind(next);
          setTicked([]);
        }}
      />
      <CommonWork kind={kind} ticked={ticked} onChange={setTicked} />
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
      <LevelSelect level={level} onChange={setLevel} />
      <DueInput due={due} repeat={repeat} onDue={setDue} onRepeat={setRepeat} />
      <div className="flex gap-2">
        <button type="submit" disabled={!text.trim() && ticked.length === 0} className="rounded-md bg-teal-600 px-3 py-1 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50">
          Add
        </button>
        <button type="button" onClick={onClose} className="rounded-md px-3 py-1 text-sm text-zinc-600 hover:bg-zinc-200 dark:text-zinc-300 dark:hover:bg-zinc-800">
          Close
        </button>
      </div>
    </form>
  );
}
