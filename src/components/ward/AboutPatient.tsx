"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_DESCRIPTION, setDescription, setFlag } from "@/lib/ward/client";
import { flagsOf, FLAGS, type Flag, type ListId, type Patient } from "@/lib/ward/types";

/** Each its own colour, to recognise on the board. */
const FLAG_TONE: Record<Flag, string> = {
  sick: "bg-rose-600 text-white",
  discharge: "bg-emerald-700 text-white",
  placement: "bg-violet-600 text-white",
  outlier: "bg-amber-400 text-zinc-950",
};

/** On the board: what's ticked on the open card, in colour. colourOnly: without the text, which is still there to hover over or read aloud. */
export function FlagBadges({ patient, colourOnly = false }: { patient: Patient; colourOnly?: boolean }) {
  const flags = flagsOf(patient);
  if (flags.length === 0) return null;
  return (
    <ul aria-label="About this patient" className={colourOnly ? "flex shrink-0 gap-1" : "mb-2 flex flex-wrap gap-1"}>
      {flags.map(({ flag, label }) =>
        colourOnly ? (
          <li key={flag} title={label} className={`h-3.5 w-6 rounded-full ${FLAG_TONE[flag]}`}>
            <span className="sr-only">{label}</span>
          </li>
        ) : (
          <li key={flag} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${FLAG_TONE[flag]}`}>
            {label}
          </li>
        ),
      )}
    </ul>
  );
}

/** On the open card, to tick. */
export function FlagBoxes({ list, patient }: { list: ListId; patient: Patient }) {
  return (
    <div role="group" aria-label="About this patient" className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
      {FLAGS.map(({ flag, label }) => (
        <label key={flag} className="flex cursor-pointer items-center gap-1.5 py-1 text-sm">
          <input type="checkbox" checked={!!patient.flags?.[flag]} onChange={(e) => setFlag(list, patient.id, flag, e.target.checked)} className="h-4 w-4 accent-teal-600" />
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${FLAG_TONE[flag]}`}>{label}</span>
        </label>
      ))}
    </div>
  );
}

/** How long after the last letter it's saved. */
const SAVE_AFTER_MS = 800;

/** On the open card, the description to type in, which saves by itself; on the board (`short`) only its first lines. */
export function Description({ list, patient, short }: { list: ListId; patient: Patient; short: boolean }) {
  if (!short) return <DescriptionBox list={list} patient={patient} />;
  if (!patient.description) return null;
  return <p className="mt-1 line-clamp-3 text-sm break-words whitespace-pre-wrap text-zinc-700 dark:text-zinc-200">{patient.description}</p>;
}

function DescriptionBox({ list, patient }: { list: ListId; patient: Patient }) {
  /** While you're typing; otherwise it shows what's saved, also when someone else changes it. */
  const [draft, setDraft] = useState<string | null>(null);
  const unsaved = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const save = () => {
    clearTimeout(timer.current);
    unsaved.current?.();
    unsaved.current = null;
  };
  // Closed while typing.
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      unsaved.current?.();
    },
    [],
  );

  return (
    <label className="mt-3 block text-sm font-medium">
      Short description
      <textarea
        value={draft ?? patient.description ?? ""}
        onChange={(e) => {
          const text = e.target.value;
          setDraft(text);
          unsaved.current = () => setDescription(list, patient.id, text);
          clearTimeout(timer.current);
          timer.current = setTimeout(save, SAVE_AFTER_MS);
        }}
        onBlur={() => {
          save();
          setDraft(null);
        }}
        maxLength={MAX_DESCRIPTION}
        rows={2}
        placeholder="e.g. 65M, CAP on day 3 of antibiotics"
        // text-base on phones: iOS zooms the page into any smaller input.
        className="mt-1 block w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-base font-normal outline-none focus:border-teal-500 sm:text-sm dark:border-zinc-700 dark:bg-zinc-950"
      />
    </label>
  );
}
