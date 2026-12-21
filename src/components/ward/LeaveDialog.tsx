"use client";

import { useState, type FormEvent } from "react";
import { DATE_INPUT_CLASS } from "@/components/DueDate";
import { formatDay, today, validDay } from "@/lib/due";
import { setLeft } from "@/lib/ward/client";
import { LEFT_KINDS, patientName, type LeftHow, type ListId, type Patient } from "@/lib/ward/types";
import { Modal } from "@/components/Modal";

/** Mark a patient discharged or demised on a date, or change that. */
export function LeaveDialog({ patient, how: initial, list, onClose }: { patient: Patient; how: LeftHow; list: ListId; onClose: () => void }) {
  const [how, setHow] = useState<LeftHow>(initial);
  const [on, setOn] = useState(patient.left?.on ?? today());
  const [error, setError] = useState<string | null>(null);

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!validDay(on)) return setError("Choose a date.");
    if (on > today()) return setError(`The date can't be after today, ${formatDay(today())}.`);
    setLeft(list, patient.id, { how, on });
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
