"use client";

import { useState } from "react";
import { DUE_TONE } from "@/components/DueDate";
import type { FirmMember } from "@/lib/ward/firms";
import { describeDue, formatDay, today, tomorrow } from "@/lib/due";
import { setPatientDeleted, setFollowUpDone, setLeft } from "@/lib/ward/client";
import { describeBirth, FOLLOW_UPS, isKind, patientName, type FollowUp, type ListId, type Patient, type WorkFilter } from "@/lib/ward/types";
import { Description } from "./AboutPatient";
import { Checks } from "./Checks";
import { DoneLine } from "./DoneLine";
import { FolderNumber } from "./FolderNumber";
import { SeenDays } from "./SeenLine";
import { TeamLine } from "./TeamDialog";
import { AddWork, CardFrame, CardName, linkButton, PatientWork, PictureButtons } from "./PatientCard";

/** A discharged or demised patient, in the columns at the right of the board. */
export function LeftCard({
  list,
  patient: p,
  members,
  filter,
  onOpen,
  onChange,
  onSticker,
  onPictures,
  onTeam,
  onMove,
}: {
  list: ListId;
  patient: Patient;
  /** Of the firm whose list it is. */
  members: FirmMember[];
  /** Show only this kind of work; its day goes by their follow-up, not by each item. */
  filter: WorkFilter;
  /** Open the card; not given on the open card itself. */
  onOpen?: () => void;
  /** Change the date, the follow-up, or discharged to demised. */
  onChange: () => void;
  onSticker: () => void;
  onPictures: () => void;
  onTeam: () => void;
  onMove?: () => void;
}) {
  const [adding, setAdding] = useState(false);
  if (!p.left) return null;
  const birth = describeBirth(p, today());
  return (
    <CardFrame patient={p} onOpen={onOpen}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <CardName patient={p} onOpen={onOpen} />
          <FolderNumber number={p.folderNumber} more={p.ward} />
          {birth && <p className="text-sm text-zinc-500 dark:text-zinc-400">Born {birth}</p>}
          <p className="mt-1 text-sm">
            {p.left.how === "demised" ? "Demised" : "Discharged"} {formatDay(p.left.on)}
          </p>
        </div>
        <PictureButtons patient={p} onSticker={onSticker} onPictures={onPictures} />
      </div>
      <Description list={list} patient={p} short={!!onOpen} />
      <TeamLine team={p.team} onChange={onTeam} />
      {!onOpen && <Checks list={list} patient={p} members={members} short={false} />}
      {!onOpen && <SeenDays list={list} patient={p} />}
      {p.leftNotes && <p className={`mt-1 text-sm break-words whitespace-pre-wrap text-zinc-600 dark:text-zinc-300 ${onOpen ? "line-clamp-3" : ""}`}>{p.leftNotes}</p>}
      {/* On the board, only what's still to do. */}
      {p.left.followUp && !(onOpen && p.left.followUp.doneAt) && <FollowUpLine list={list} patient={p} followUp={p.left.followUp} />}
      <PatientWork list={list} patient={p} todo={p.work.filter((w) => !w.doneAt && isKind(w, filter))} onOpen={onOpen}>
        {adding && <AddWork list={list} patientId={p.id} initialKind={filter.kind ?? "bloods"} initialLevel={filter.level} initialDue={p.left.followUp?.on ?? tomorrow()} onClose={() => setAdding(false)} />}
      </PatientWork>
      {p.left.how === "discharged" && !adding && (
        <button type="button" onClick={() => setAdding(true)} className="mt-3 block text-sm font-medium text-teal-700 hover:underline dark:text-teal-300">
          ＋ Add work
        </button>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" onClick={() => setLeft(list, p, null)} className={linkButton} title={`Back to ${p.ward}`}>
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
            if (confirm(`Delete ${patientName(p)}, their ward work and their pictures? You can restore them under Deleted items.`)) setPatientDeleted(list, p.id, true);
          }}
          className={`${linkButton} hover:text-rose-600 dark:hover:text-rose-400`}
        >
          Delete
        </button>
      </div>
    </CardFrame>
  );
}

/** The follow-up, to tick off once it's done; the clinic is as needed, so there's nothing to tick. */
function FollowUpLine({ list, patient, followUp }: { list: ListId; patient: Patient; followUp: FollowUp }) {
  const { kind, on, doneAt } = followUp;
  const label = FOLLOW_UPS.find((f) => f.kind === kind)?.label;
  if (kind === "clinic") return <p className="mt-1 text-sm">{label}</p>;
  const due = on ? describeDue(on) : null;
  return (
    <div className="mt-2 flex items-start gap-1 text-sm">
      <div className="min-w-0 flex-1">
        <label className="flex cursor-pointer items-start gap-2 py-1 font-medium">
          <input type="checkbox" checked={!!doneAt} onChange={(e) => setFollowUpDone(list, patient.id, followUp, e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-teal-600" />
          <span className={doneAt ? "text-zinc-400 line-through dark:text-zinc-500" : ""}>{label}</span>
        </label>
        <DoneLine list={list} patient={patient} what={label ?? "Follow-up"} record={followUp} onChange={(change) => setFollowUpDone(list, patient.id, followUp, change)} />
      </div>
      {due && (
        <span title={due.when === "late" && !doneAt ? "Overdue" : undefined} className={`mt-1 shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${DUE_TONE[doneAt ? "later" : due.when]}`}>
          {due.label}
        </span>
      )}
    </div>
  );
}
