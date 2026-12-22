"use client";

import { useState, type FormEvent } from "react";
import { DATE_INPUT_CLASS } from "@/components/DueDate";
import { formatDay, today, validDay } from "@/lib/due";
import { MAX_NOTES, setLeft } from "@/lib/ward/client";
import { FOLLOW_UPS, LEFT_KINDS, patientName, toNewWork, WORK_KINDS, type FollowUp, type FollowUpKind, type LeftHow, type ListId, type NewWork, type Patient, type Timing, type WorkKind } from "@/lib/ward/types";
import { Modal } from "@/components/Modal";
import { CommonWork, KindPicker, LevelSelect, TimingSelect } from "./PatientCard";

/** ticked: of the common ones. */
type Draft = NewWork & { ticked: string[] };
const NO_WORK: Draft = { kind: "bloods", text: "", timing: null, level: null, ticked: [] };
const fromDraft = ({ ticked, ...work }: Draft) => toNewWork(ticked, work);
const MOPD_KINDS = WORK_KINDS.filter((k) => k.kind !== "discharge");

/** Mark a patient discharged (with their follow-up) or demised on a date, or change that. */
export function LeaveDialog({ patient, how: initial, followUp: suggested, list, onClose }: { patient: Patient; how: LeftHow; /** To start with, instead of the one they have. */ followUp?: FollowUpKind; list: ListId; onClose: () => void }) {
  const [how, setHow] = useState<LeftHow>(initial);
  const [on, setOn] = useState(patient.left?.on ?? today());
  const before = patient.left?.followUp ?? null;
  const [kind, setKind] = useState<FollowUpKind | null>(suggested ?? before?.kind ?? null);
  const [followUpOn, setFollowUpOn] = useState(before?.on ?? "");
  const [notes, setNotes] = useState(patient.leftNotes ?? "");
  const [work, setWork] = useState<NewWork[]>([]);
  // Typed, but not added to `work` yet.
  const [draft, setDraft] = useState<Draft>(NO_WORK);
  const [error, setError] = useState<string | null>(null);

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!validDay(on)) return setError("Choose a date.");
    if (on > today()) return setError(`The date can't be after today, ${formatDay(today())}.`);
    let followUp: FollowUp | null = null;
    const chosen = how === "discharged" ? FOLLOW_UPS.find((f) => f.kind === kind) : undefined;
    if (chosen) {
      const day = chosen.date !== "none" && validDay(followUpOn) ? followUpOn : null;
      if (chosen.date === "needed" && !day) return setError("Choose the date of the follow-up.");
      if (day && day < on) return setError("The follow-up can't be before the discharge.");
      const same = before?.kind === chosen.kind && before.on === day;
      followUp = same ? before : { kind: chosen.kind, on: day, doneAt: null };
    }
    const toAdd = [...work, ...fromDraft(draft)];
    setLeft(list, patient, { how, on, followUp }, followUp?.kind === "mopd" ? toAdd : [], notes);
    onClose();
  };

  return (
    <Modal title={patientName(patient)} onClose={onClose}>
      {/* noValidate: the message above, not the browser's own. */}
      <form onSubmit={save} noValidate className="space-y-4 text-sm">
        <div role="radiogroup" aria-label="Outcome" className="flex gap-2">
          {LEFT_KINDS.map((k) => (
            <button
              key={k.how}
              type="button"
              role="radio"
              aria-checked={how === k.how}
              onClick={() => setHow(k.how)}
              className={`flex-1 rounded-md border px-3 py-2 font-medium ${
                how === k.how
                  ? "border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-400 dark:bg-teal-950 dark:text-teal-100"
                  : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
              }`}
            >
              {k.label}
            </button>
          ))}
        </div>
        <label className="block font-medium">
          {how === "demised" ? "Date demised" : "Date of discharge"}
          <input type="date" value={on} max={today()} onChange={(e) => setOn(e.target.value)} className={`mt-1 block font-normal ${DATE_INPUT_CLASS}`} />
        </label>
        {how === "discharged" && (
          <fieldset className="min-w-0 space-y-1">
            <legend className="mb-1 font-medium">Follow-up</legend>
            {[...FOLLOW_UPS, { kind: null, label: "None", date: "none" as const }].map((f) => (
              <div key={f.label}>
                <label className="flex cursor-pointer items-center gap-2 py-1">
                  <input type="radio" name="follow-up" checked={kind === f.kind} onChange={() => setKind(f.kind)} className="h-4 w-4 accent-teal-600" />
                  {f.label}
                </label>
                {kind === f.kind && f.date !== "none" && (
                  <label className="mb-1 ml-6 flex flex-wrap items-center gap-2 text-zinc-600 dark:text-zinc-400">
                    {f.kind === "mopd" ? "MOPD date" : "Phone on (optional)"}
                    <input type="date" value={followUpOn} min={on} onChange={(e) => setFollowUpOn(e.target.value)} className={DATE_INPUT_CLASS} />
                  </label>
                )}
                {kind === "mopd" && f.kind === "mopd" && <MopdWork work={work} draft={draft} onWork={setWork} onDraft={setDraft} />}
              </div>
            ))}
          </fieldset>
        )}
        <label className="block font-medium">
          Notes
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            maxLength={MAX_NOTES}
            placeholder={how === "demised" ? "Anything to remember" : "e.g. diagnosis, medication, what to follow up"}
            className={`mt-1 block w-full font-normal ${DATE_INPUT_CLASS}`}
          />
        </label>
        {error && (
          <p role="alert" className="text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md border border-zinc-300 px-3 py-1.5 font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
            Cancel
          </button>
          <button type="submit" className="rounded-md bg-teal-600 px-4 py-1.5 font-medium text-white hover:bg-teal-700">
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Work to do at the MOPD visit, saved along with the discharge. Not a form: it's inside one. */
function MopdWork({ work, draft, onWork, onDraft }: { work: NewWork[]; draft: Draft; onWork: (work: NewWork[]) => void; onDraft: (draft: Draft) => void }) {
  const add = () => {
    const more = fromDraft(draft);
    if (more.length === 0) return;
    onWork([...work, ...more]);
    onDraft({ ...draft, ticked: [], text: "", timing: draft.kind === "procedure" ? "anytime" : null });
  };
  const setKind = (kind: WorkKind) => onDraft({ ...draft, kind, ticked: [], timing: kind === "procedure" ? (draft.timing ?? "anytime") : null });
  return (
    <div role="group" aria-label="Work for MOPD" className="mb-2 ml-6 space-y-2 rounded-md bg-zinc-50 p-2 dark:bg-zinc-950">
      <p className="font-medium">Work for MOPD</p>
      {work.length > 0 && (
        <ul>
          {work.map((w, i) => {
            const kind = WORK_KINDS.find((k) => k.kind === w.kind);
            return (
              <li key={i} className="flex items-start gap-2 py-0.5">
                <span role="img" aria-label={kind?.label}>
                  {kind?.icon}
                </span>
                <span className="min-w-0 flex-1 break-words">{w.text}</span>
                <button
                  type="button"
                  onClick={() => onWork(work.filter((_, n) => n !== i))}
                  aria-label={`Remove ${w.text}`}
                  className="rounded px-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-rose-600 dark:hover:bg-zinc-800"
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <KindPicker kind={draft.kind} kinds={MOPD_KINDS} onChange={setKind} />
      <CommonWork kind={draft.kind} ticked={draft.ticked} onChange={(ticked) => onDraft({ ...draft, ticked })} />
      <div className="flex gap-2">
        <input
          value={draft.text}
          onChange={(e) => onDraft({ ...draft, text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            // Add this, rather than save the discharge.
            e.preventDefault();
            add();
          }}
          maxLength={500}
          autoComplete="off"
          aria-label="What needs to be done at MOPD"
          placeholder={WORK_KINDS.find((k) => k.kind === draft.kind)?.placeholder}
          className={`min-w-0 flex-1 ${DATE_INPUT_CLASS}`}
        />
        <button
          type="button"
          onClick={add}
          disabled={!draft.text.trim() && draft.ticked.length === 0}
          className="rounded-md border border-zinc-300 px-3 py-1 font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
        >
          Add
        </button>
      </div>
      {draft.kind === "procedure" && <TimingSelect timing={draft.timing ?? "anytime"} onChange={(timing: Timing) => onDraft({ ...draft, timing })} />}
      <LevelSelect level={draft.level} onChange={(level) => onDraft({ ...draft, level })} />
    </div>
  );
}
