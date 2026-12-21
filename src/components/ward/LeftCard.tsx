"use client";

import { formatDay } from "@/lib/due";
import { deletePatient, setLeft } from "@/lib/ward/client";
import { patientName, type ListId, type Patient } from "@/lib/ward/types";
import { linkButton, PictureButtons, WorkList } from "./PatientCard";

/** A discharged or demised patient, in the columns at the right of the board. */
export function LeftCard({
  list,
  patient: p,
  onChange,
  onSticker,
  onPictures,
  onMove,
}: {
  list: ListId;
  patient: Patient;
  /** Change the date, or discharged to demised. */
  onChange: () => void;
  onSticker: () => void;
  onPictures: () => void;
  onMove?: () => void;
}) {
  if (!p.left) return null;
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
          <p className="break-words text-sm text-zinc-500 dark:text-zinc-400">{[p.folderNumber, p.ward].filter(Boolean).join(" · ")}</p>
          <p className="mt-1 text-sm">
            {p.left.how === "demised" ? "Demised" : "Discharged"} {formatDay(p.left.on)}
          </p>
        </div>
        <PictureButtons patient={p} onSticker={onSticker} onPictures={onPictures} />
      </div>
      {p.work.length > 0 && <WorkList list={list} patient={p} items={p.work} />}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" onClick={() => setLeft(list, p.id, null)} className={linkButton} title={`Back to ${p.ward}`}>
          Put back
        </button>
        <button type="button" onClick={onChange} className={linkButton}>
          Change
        </button>
        {onMove && (
          <button type="button" onClick={onMove} className={linkButton} title="Move to another list, e.g. a firm's">
            Move
          </button>
        )}
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => {
            if (confirm(`Delete ${patientName(p)}, their ward work and their pictures for good?`)) deletePatient(list, p);
          }}
          className={`${linkButton} hover:text-rose-600 dark:hover:text-rose-400`}
        >
          Delete
        </button>
      </div>
    </article>
  );
}
