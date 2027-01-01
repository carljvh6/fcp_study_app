"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { addWork, changeWorkDone, setWorkDeleted, setWorkDone, setWorkLevel, setWorkPlan, setWorkTiming } from "@/lib/ward/client";
import { DATE_INPUT_CLASS, DueDate, DueInput } from "@/components/DueDate";
import { cleanPlan, today, tomorrow, validDay, type Repeat } from "@/lib/due";
import type { FirmMember } from "@/lib/ward/firms";
import { useToday } from "@/lib/useToday";
import { describeBirth, inFilter, LEVELS, patientName, TIMINGS, toNewWork, WORK_KINDS, type LeftHow, type Level, type ListId, type Patient, type Timing, type WorkFilter, type WorkItem, type WorkKind } from "@/lib/ward/types";
import { describeDeleted, RestoreButton } from "@/components/DeletedItems";
import { Description, FlagBadges, FlagBoxes } from "./AboutPatient";
import { Checks } from "./Checks";
import { DragHandle, useCardDrag } from "./DragCards";
import { DoneLine } from "./DoneLine";
import { FolderNumber } from "./FolderNumber";
import { SeenDays, SeenToday } from "./SeenLine";
import { TeamLine } from "./TeamDialog";

export const linkButton = "text-xs font-medium text-zinc-500 hover:text-teal-700 hover:underline dark:text-zinc-400 dark:hover:text-teal-300";

/** Below something, to open or unfold more. */
const moreButton = "rounded-md bg-zinc-100 px-2 py-1 text-xs font-medium text-zinc-700 tabular-nums hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700";

/** Around a patient's card: on the board to drag, or as the inside of the dialog it opens in, which has their name as its title. faded: for a patient who's been seen today. */
export function CardFrame({ patient, faded, onOpen, children }: { patient: Patient; faded?: boolean; onOpen?: () => void; children: ReactNode }) {
  const drag = useCardDrag(patient.id);
  if (!onOpen) return <article>{children}</article>;
  return (
    <article
      data-card={patient.id}
      onPointerDown={drag.onCard}
      className={`rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900 ${faded ? "opacity-70" : "shadow-sm"} ${drag.className}`}
    >
      {children}
    </article>
  );
}

/** Opens the card too, and has the handle to drag it by. For the keyboard, there's "Open card". */
export const CardName = ({ patient, onOpen }: { patient: Patient; onOpen?: () => void }) =>
  onOpen && (
    <div className="flex items-start">
      <DragHandle patientId={patient.id} />
      <h3 onClick={onOpen} className="min-w-0 cursor-pointer break-words font-semibold leading-snug hover:underline">
        {patientName(patient)}
      </h3>
    </div>
  );

/** In a minimised column: only their name, to click for the whole card, and to drag. On a ward also whether they still have to be clerked, the colours of their labels, and whether they were seen today. */
export function NameCard({ patient, onOpen }: { patient: Patient; onOpen: () => void }) {
  const drag = useCardDrag(patient.id);
  const day = useToday();
  const seen = !!patient.seen?.[day]?.doneAt;
  const onWard = !patient.left;
  return (
    <article
      data-card={patient.id}
      onPointerDown={drag.onCard}
      className={`flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 dark:border-zinc-800 dark:bg-zinc-900 ${drag.className}`}
    >
      <DragHandle patientId={patient.id} />
      {/* The marks go below a long name. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 py-1">
        <h3 className="max-w-full grow">
          <button type="button" onClick={onOpen} className="w-full cursor-pointer py-1 text-left text-sm font-semibold break-words hover:underline">
            {patientName(patient)}
          </button>
        </h3>
        {onWard && (
          <div className="flex items-center gap-1 py-1 empty:hidden">
            {!patient.checks?.clerked?.doneAt && (
              <span className="rounded border border-zinc-400 px-1.5 text-xs whitespace-nowrap text-zinc-700 dark:border-zinc-500 dark:text-zinc-200">Not clerked</span>
            )}
            <FlagBadges patient={patient} colourOnly />
          </div>
        )}
      </div>
      {onWard && (
        <span
          role="img"
          aria-label={seen ? "Seen today" : "Not seen today"}
          title={seen ? "Seen today" : "Not seen today"}
          className={`w-5 shrink-0 text-center font-bold ${seen ? "text-emerald-700 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}
        >
          {seen ? "✓" : "✗"}
        </span>
      )}
    </article>
  );
}

/** A patient's work: what's still to do on the board (`filter`), and on their open card everything, with what's done and deleted. */
export function PatientWork({ list, patient: p, todo, onOpen, children }: { list: ListId; patient: Patient; /** What the board shows. */ todo: WorkItem[]; onOpen?: () => void; /** To add work. */ children?: ReactNode }) {
  const done = p.work.filter((w) => w.doneAt);
  if (onOpen) {
    return (
      <>
        {todo.length > 0 && <WorkList list={list} patient={p} items={todo} />}
        {children}
        <button type="button" onClick={onOpen} aria-label={`Open the card of ${patientName(p)}`} className={`mt-2 ${moreButton}`}>
          Open card{done.length > 0 && ` (${done.length} done)`}
        </button>
      </>
    );
  }
  const open = p.work.filter((w) => !w.doneAt);
  const heading = "mt-4 text-sm font-semibold";
  return (
    <>
      <h3 className={heading}>To do ({open.length})</h3>
      <WorkList list={list} patient={p} items={open} />
      {children}
      <h3 className={heading}>Done ({done.length})</h3>
      <WorkList list={list} patient={p} items={done} />
      {p.deletedWork.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold">Deleted ({p.deletedWork.length})</summary>
          <ul className="mt-1 text-sm">
            {p.deletedWork.map((w) => (
              <li key={w.id} className="flex items-start gap-2 py-1">
                <div className="min-w-0 flex-1">
                  <p className="break-words">
                    {WORK_KINDS.find((k) => k.kind === w.kind)?.icon} {w.text}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">{w.deleted && describeDeleted(w.deleted)}</p>
                </div>
                <RestoreButton what={w.text} onClick={() => setWorkDeleted(list, p.id, w.id, false)} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

export function PatientCard({
  list,
  patient: p,
  members,
  filter,
  startAdding,
  onOpen,
  onEdit,
  onSticker,
  onPictures,
  onTeam,
  onMove,
  onLeave,
}: {
  list: ListId;
  patient: Patient;
  /** Of the firm whose list it is. */
  members: FirmMember[];
  /** Show only this work. */
  filter: WorkFilter;
  startAdding: boolean;
  /** Open the card; not given on the open card itself. */
  onOpen?: () => void;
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
  const day = useToday();
  const birth = describeBirth(p, day);

  return (
    <CardFrame patient={p} faded={!!p.seen?.[day]?.doneAt} onOpen={onOpen}>
      {onOpen && <FlagBadges patient={p} />}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <CardName patient={p} onOpen={onOpen} />
          {/* The board has it under its ward. */}
          <FolderNumber number={p.folderNumber} more={!onOpen && p.ward} />
          {birth && <p className="text-sm text-zinc-500 dark:text-zinc-400">Born {birth}</p>}
        </div>
        <PictureButtons patient={p} onSticker={onSticker} onPictures={onPictures} />
      </div>

      <Description list={list} patient={p} short={!!onOpen} />
      {!onOpen && <FlagBoxes list={list} patient={p} />}
      <TeamLine team={p.team} onChange={onTeam} />
      <Checks list={list} patient={p} members={members} short={!!onOpen} />
      <SeenToday list={list} patient={p} />
      <SeenDays list={list} patient={p} />

      <PatientWork list={list} patient={p} todo={p.work.filter((w) => !w.doneAt && inFilter(w, filter))} onOpen={onOpen}>
        {adding && <AddWork list={list} patientId={p.id} initialKind={filter.kind ?? "bloods"} initialLevel={filter.level} initialDue={filter.day === "today" ? today() : tomorrow()} onClose={() => setAdding(false)} />}
      </PatientWork>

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
    </CardFrame>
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
                onClick={() => setWorkDeleted(list, patient.id, w.id, true)}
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
