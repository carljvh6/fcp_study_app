"use client";

import { setCheck, setClerkLevel } from "@/lib/ward/client";
import type { FirmMember } from "@/lib/ward/firms";
import { checksOf, LEVELS, type Level, type ListId, type Patient } from "@/lib/ward/types";
import { DoneLine } from "./DoneLine";

/** What someone is, as the firm has them or as they're seeing this patient; null if that's not known. */
const levelOf = (name: string, patient: Patient, members: FirmMember[]): Level | null =>
  members.find((m) => m.status === "active" && m.name === name)?.level ?? LEVELS.find(({ level }) => level !== "consultant" && patient.team?.[level] === name)?.level ?? null;

/**
 * Whether they've been clerked, reviewed by the reg (if a student or intern clerked them) and seen on the consultant
 * ward round. On the board (`short`) only what hasn't been done; on the open card all, with who did it and when.
 */
export function Checks({ list, patient, members, short }: { list: ListId; patient: Patient; members: FirmMember[]; short: boolean }) {
  const needsLevel = !!patient.checks?.clerked?.doneAt && !patient.checks.clerked.level;
  const shown = checksOf(patient).filter(({ check, record }) => !short || !record.doneAt || (check === "clerked" && needsLevel));
  if (shown.length === 0) return null;
  return (
    <div role="group" aria-label="Clerked and reviewed" className="mt-2">
      {shown.map(({ check, label, record }) => {
        const levelFor = (name: string) => (check === "clerked" ? levelOf(name, patient, members) : undefined);
        return (
          <div key={check}>
            <div className="flex flex-wrap items-center gap-x-3">
              <label className="flex cursor-pointer items-center gap-2 py-1 text-sm font-medium">
                <input type="checkbox" checked={!!record.doneAt} onChange={(e) => setCheck(list, patient, check, e.target.checked, levelFor)} className="h-4 w-4 shrink-0 accent-teal-600" />
                {label}
              </label>
              {check === "clerked" && record.doneAt && <ClerkLevel level={record.level ?? null} onChange={(level) => setClerkLevel(list, patient.id, level)} />}
            </div>
            {!short && <DoneLine list={list} patient={patient} what={label} record={record} onChange={(change) => setCheck(list, patient, check, change, levelFor)} />}
          </div>
        );
      })}
    </div>
  );
}

/** Whether a student, intern, … clerked them: that decides if the reg still has to review. */
function ClerkLevel({ level, onChange }: { level: Level | null; onChange: (level: Level) => void }) {
  return (
    <select
      value={level ?? ""}
      onChange={(e) => onChange(e.target.value as Level)}
      aria-label="Who clerked: student, intern, reg or consultant"
      className={`cursor-pointer rounded-full px-2 py-0.5 text-xs font-medium ${
        level ? "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300" : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200"
      }`}
    >
      {!level && <option value="">By a student, intern, reg?</option>}
      {LEVELS.map((l) => (
        <option key={l.level} value={l.level}>
          By {l.level === "intern" ? "an" : "a"} {l.label.toLowerCase()}
        </option>
      ))}
    </select>
  );
}
