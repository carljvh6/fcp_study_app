"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { dayOf, formatDay } from "@/lib/due";
import { useToday } from "@/lib/useToday";
import { setSeen } from "@/lib/ward/client";
import { patientName, seenDays, type ListId, type Patient } from "@/lib/ward/types";
import { DoneDialog, DoneLine } from "./DoneLine";

function SeenBy({ list, patient, day }: { list: ListId; patient: Patient; day: string }) {
  const record = patient.seen?.[day];
  if (!record) return null;
  return (
    <DoneLine
      list={list}
      patient={patient}
      what={`${patientName(patient)} on ${formatDay(day)}`}
      record={record}
      seenOn={day}
      onUndo={() => setSeen(list, patient, day, false)}
      onChange={(change) => setSeen(list, patient, day, change)}
    />
  );
}

/** On the card of a patient on a ward: a box to tick once they've been seen, empty again every new day. */
export function SeenToday({ list, patient }: { list: ListId; patient: Patient }) {
  const day = useToday();
  return (
    <div className="mt-2">
      <label className="flex w-fit cursor-pointer items-center gap-2 py-1 text-sm font-medium">
        <input type="checkbox" checked={!!patient.seen?.[day]?.doneAt} onChange={(e) => setSeen(list, patient, day, e.target.checked)} className="h-4 w-4 shrink-0 accent-teal-600" />
        Seen today
      </label>
      <SeenBy list={list} patient={patient} day={day} />
    </div>
  );
}

/** Every day they were seen and by whom, latest first, to add one that nobody ticked; folded up until you click it. */
export function SeenDays({ list, patient }: { list: ListId; patient: Patient }) {
  const [adding, setAdding] = useState(false);
  const days = seenDays(patient);
  return (
    <details className="mt-1">
      <summary className="w-fit cursor-pointer text-xs font-medium text-zinc-600 dark:text-zinc-400">Days seen ({days.length})</summary>
      <ul className="mt-1 max-h-60 overflow-y-auto">
        {days.map(({ day }) => (
          <li key={day}>
            <SeenBy list={list} patient={patient} day={day} />
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setAdding(true)} className="mt-1 ml-6 text-xs font-medium text-teal-700 hover:underline dark:text-teal-300">
        ＋ Add a day
      </button>
      {/* Not inside the card, as in DoneLine. */}
      {adding &&
        createPortal(
          <DoneDialog
            list={list}
            patient={patient}
            what={patientName(patient)}
            record={{ doneAt: null }}
            doneAt={null}
            seenOn={null}
            onChange={(change) => setSeen(list, patient, dayOf(change.doneAt), change)}
            onClose={() => setAdding(false)}
          />,
          document.body,
        )}
    </details>
  );
}
