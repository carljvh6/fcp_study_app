"use client";

import { useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { DATE_INPUT_CLASS } from "@/components/DueDate";
import { Modal } from "@/components/Modal";
import { dayOf, formatMoment, timeOfDay, today, validDay, yesterday } from "@/lib/due";
import { myName, useFirmMembers } from "@/lib/ward/firms";
import { LEVELS, seenDays, type DoneLog, type DoneRecord, type ListId, type Patient } from "@/lib/ward/types";

type Change = { doneAt: string; doneBy: string };
type Props = { list: ListId; patient: Patient; what: string; record: DoneRecord; /** Not for work, but for the patient having been seen, on this day; null: on a day to choose. */ seenOn?: string | null; /** To mark it not done after all; without it, that's not offered here. */ onUndo?: () => void; onChange: (change: Change) => void };

/** Below something that's ticked off: when it was done and by whom, to click and change. */
export function DoneLine(props: Props) {
  const [open, setOpen] = useState(false);
  const { what, record, seenOn } = props;
  if (!record.doneAt) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Change who ${seenOn ? "saw" : "did"} ${what} and when`}
        className="mb-1 ml-6 block text-left text-xs break-words text-zinc-500 hover:text-teal-700 dark:text-zinc-400 dark:hover:text-teal-300"
      >
        {seenOn ? "Seen" : "Done"} {formatMoment(record.doneAt)}
        {record.doneBy && ` by ${record.doneBy}`} · <span className="font-medium underline">Change</span>
      </button>
      {/* Not inside the card: that can be dragged, and so could the popup's text. */}
      {open && createPortal(<DoneDialog {...props} doneAt={record.doneAt} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

const SOMEONE_ELSE = "+";

/** doneAt: null if it isn't marked yet, to fill in afterwards. */
export function DoneDialog({ list, patient, what, record, doneAt, seenOn, onUndo, onChange, onClose }: Props & { doneAt: string | null; onClose: () => void }) {
  const seen = seenOn !== undefined;
  const { data: members } = useFirmMembers(list);
  const [who, setWho] = useState(record.doneBy ?? (doneAt ? "" : myName()));
  const [other, setOther] = useState("");
  const [day, setDay] = useState(() => (doneAt ? dayOf(doneAt) : yesterday()));
  const [time, setTime] = useState(() => (doneAt ? timeOfDay(doneAt) : ""));
  const [error, setError] = useState<string | null>(null);

  const inFirm = [...new Set((members ?? []).flatMap((m) => (m.status === "active" ? [m.name] : [])))];
  // You, those seeing the patient, the firm, and whoever else did something for them.
  const names = [myName(), record.doneBy, ...Object.values(patient.team ?? {}), ...inFirm, ...(seen ? seenDays(patient) : patient.work).map((r) => r.doneBy)];
  const levelOf = (name: string) => LEVELS.find((l) => l.level === members?.find((m) => m.name === name)?.level)?.label;
  const people = [...new Set(names.filter((name) => !!name))] as string[];

  const didIt = seen ? "saw them" : "did it";

  const save = (e: FormEvent) => {
    e.preventDefault();
    const doneBy = (who === SOMEONE_ELSE ? other : who).trim().slice(0, 200);
    if (!doneBy) return setError(who === SOMEONE_ELSE ? inFirm.length > 0 ? "Choose someone, or type their name." : `Type the name of who ${didIt}.` : `Choose who ${didIt}.`);
    if (!validDay(day) || !time) return setError(seenOn ? "Fill in the time." : "Fill in the date and the time.");
    if (!doneAt && seen && patient.seen?.[day]?.doneAt) return setError("They're already marked seen on that day. Use Change in the list for that.");
    // As it was, to the second, if you didn't change it.
    const at = doneAt && day === dayOf(doneAt) && time === timeOfDay(doneAt) ? doneAt : new Date(`${day}T${time}:00`).toISOString();
    if (at !== doneAt && at > new Date().toISOString()) return setError("The time can't be later than now.");
    if (at !== doneAt || doneBy !== record.doneBy) onChange({ doneAt: at, doneBy });
    onClose();
  };

  return (
    <Modal title={`Who ${didIt}, and when`} onClose={onClose}>
      {/* noValidate: the messages above, not the browser's own. */}
      <form onSubmit={save} noValidate autoComplete="off" className="space-y-4 text-sm">
        <p className="break-words">{what}</p>
        <div className="space-y-2">
          <label className="block font-medium">
            {seen ? "Seen by" : "Done by"}
            <select value={who} onChange={(e) => setWho(e.target.value)} className={`mt-1 block w-full font-normal ${DATE_INPUT_CLASS}`}>
              {!record.doneBy && <option value="">Choose…</option>}
              {people.map((name) => (
                <option key={name} value={name}>
                  {name}
                  {levelOf(name) && ` (${levelOf(name)})`}
                </option>
              ))}
              <option value={SOMEONE_ELSE}>Someone else…</option>
            </select>
          </label>
          {who === SOMEONE_ELSE && (
            <>
              {inFirm.length > 0 && (
                <div role="group" aria-label="From the firm" className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                  {inFirm.map((name) => (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={other === name}
                      onClick={() => {
                        setOther(name);
                        setError(null);
                      }}
                      className={`max-w-full rounded-full border px-3 py-1 break-words ${
                        other === name
                          ? "border-teal-600 bg-teal-50 font-medium text-teal-900 dark:border-teal-400 dark:bg-teal-950 dark:text-teal-100"
                          : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
                      }`}
                    >
                      {name}
                      {levelOf(name) && ` (${levelOf(name)})`}
                    </button>
                  ))}
                </div>
              )}
              <input
                value={other}
                onChange={(e) => setOther(e.target.value)}
                maxLength={200}
                aria-label="Their name"
                placeholder={inFirm.length > 0 ? "Or type their name" : "Their name"}
                className={`block w-full ${DATE_INPUT_CLASS}`}
              />
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          {/* Each day has its own record of them being seen. */}
          {!seenOn && (
            <label className="block font-medium">
              {seen ? "Date seen" : "Date done"}
              <input type="date" value={day} max={today()} onChange={(e) => setDay(e.target.value)} className={`mt-1 block font-normal ${DATE_INPUT_CLASS}`} />
            </label>
          )}
          <label className="block font-medium">
            {seen ? "Time seen" : "Time done"}
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={`mt-1 block font-normal ${DATE_INPUT_CLASS}`} />
          </label>
        </div>
        {doneAt && <Log record={record} doneAt={doneAt} seen={seen} />}
        {error && (
          <p role="alert" className="text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          {onUndo && (
            <button
              type="button"
              onClick={() => {
                onUndo();
                onClose();
              }}
              className="mr-auto rounded-md border border-zinc-300 px-3 py-1.5 font-medium text-rose-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-rose-400 dark:hover:bg-zinc-800"
            >
              Not {seen ? "seen" : "done"}
            </button>
          )}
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

const logText = (what: DoneLog["what"], seen: boolean) => (what === "changed" ? "Changed" : `Marked ${what === "undone" ? "not " : ""}${seen ? "seen" : "done"}`);

/** What was really marked, when and by whom. */
function Log({ record, doneAt, seen }: { record: DoneRecord; doneAt: string; seen: boolean }) {
  const log: DoneLog[] = record.log?.length ? record.log : [{ what: "done", at: doneAt, by: record.doneBy ?? null, uid: null }];
  return (
    <section aria-label="Record" className="rounded-md bg-zinc-50 p-2 text-xs text-zinc-600 dark:bg-zinc-950 dark:text-zinc-400">
      <h3 className="font-medium">Record (stays as it is)</h3>
      <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto">
        {[...log]
          .sort((a, b) => a.at.localeCompare(b.at))
          .map((l, i) => (
            <li key={i} className="break-words">
              {logText(l.what, seen)} {formatMoment(l.at)}
              {l.by && ` by ${l.by}`}
              {l.doneAt && `: ${seen ? "seen" : "done"} ${formatMoment(l.doneAt)} by ${l.doneBy}`}
            </li>
          ))}
      </ul>
    </section>
  );
}
