"use client";

import { formatDay } from "@/lib/due";
import { useToday } from "@/lib/useToday";
import { setSeen } from "@/lib/ward/client";
import { patientName, seenDays, type ListId, type Patient } from "@/lib/ward/types";
import { DoneLine } from "./DoneLine";

function SeenBy({ list, patient, day }: { list: ListId; patient: Patient; day: string }) {
  const record = patient.seen?.[day];
  if (!record) return null;
  return (
    <DoneLine list={list} patient={patient} what={`${patientName(patient)} on ${formatDay(day)}`} record={record} seenOn={day} onChange={(change) => setSeen(list, patient, day, change)} />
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

/** Every day they were seen and by whom, latest first; folded up until you click it. */
export function SeenDays({ list, patient }: { list: ListId; patient: Patient }) {
  const days = seenDays(patient);
  if (days.length === 0) return null;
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
    </details>
  );
}
