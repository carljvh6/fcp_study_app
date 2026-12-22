"use client";

import { useState, type FormEvent } from "react";
import { DATE_INPUT_CLASS } from "@/components/DueDate";
import { Modal } from "@/components/Modal";
import { setTeam } from "@/lib/ward/client";
import { myName, useFirmMembers } from "@/lib/ward/firms";
import { patientName, TEAM_LEVELS, type ListId, type Patient, type Team, type TeamLevel } from "@/lib/ward/types";

/** On a patient's card: the student, intern and reg seeing them, to click and change. */
export function TeamLine({ team, onChange }: { team?: Team; onChange: () => void }) {
  const people = TEAM_LEVELS.filter((l) => team?.[l.level]);
  return (
    <button
      type="button"
      onClick={onChange}
      aria-label={people.length > 0 ? "Change who's seeing this patient" : undefined}
      className="mt-1 block text-left text-xs break-words text-zinc-600 hover:text-teal-700 dark:text-zinc-400 dark:hover:text-teal-300"
    >
      {people.length === 0 ? (
        <span className="font-medium">＋ Student, intern, reg</span>
      ) : (
        <>
          {people.map((l) => (
            <span key={l.level}>
              {l.label}: <span className="font-medium">{team?.[l.level]}</span> ·{" "}
            </span>
          ))}
          <span className="font-medium underline">Change</span>
        </>
      )}
    </button>
  );
}

const SOMEONE_ELSE = "+";
type Choice = { who: string; other: string };

/** Choose one person for each of student, intern and reg. */
export function TeamDialog({ patient, list, patients, onClose }: { patient: Patient; list: ListId; /** The whole list, for the names used before. */ patients: Patient[]; onClose: () => void }) {
  const { data: members } = useFirmMembers(list);
  const [choices, setChoices] = useState(
    () => Object.fromEntries(TEAM_LEVELS.map(({ level }) => [level, { who: patient.team?.[level] ?? "", other: "" }])) as Record<TeamLevel, Choice>,
  );

  const save = (e: FormEvent) => {
    e.preventDefault();
    const team: Team = {};
    for (const { level } of TEAM_LEVELS) {
      const { who, other } = choices[level];
      const name = (who === SOMEONE_ELSE ? other : who).trim().slice(0, 200);
      if (name) team[level] = name;
    }
    setTeam(list, patient.id, team);
    onClose();
  };

  /** Those who have that role first, then the rest of the firm. */
  const namesFor = (level: TeamLevel) => {
    const active = (members ?? []).filter((m) => m.status === "active");
    const before = patients.flatMap((p) => p.team?.[level] ?? []).sort((a, b) => a.localeCompare(b));
    return [...new Set([...active.filter((m) => m.level === level).map((m) => m.name), patient.team?.[level] ?? "", ...before, ...active.map((m) => m.name), ...(list ? [] : [myName()])])].filter(Boolean);
  };

  return (
    <Modal title={`Who's seeing ${patientName(patient)}`} onClose={onClose}>
      <form onSubmit={save} autoComplete="off" className="space-y-4 text-sm">
        {TEAM_LEVELS.map(({ level, label }) => {
          const { who, other } = choices[level];
          const set = (change: Partial<Choice>) => setChoices({ ...choices, [level]: { ...choices[level], ...change } });
          return (
            <div key={level} className="space-y-2">
              <label className="block font-medium">
                {label}
                <select value={who} onChange={(e) => set({ who: e.target.value })} className={`mt-1 block w-full font-normal ${DATE_INPUT_CLASS}`}>
                  <option value="">Nobody</option>
                  {namesFor(level).map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                  <option value={SOMEONE_ELSE}>Someone else…</option>
                </select>
              </label>
              {who === SOMEONE_ELSE && (
                <input
                  autoFocus
                  value={other}
                  onChange={(e) => set({ other: e.target.value })}
                  maxLength={200}
                  aria-label={`Name of the ${label.toLowerCase()}`}
                  placeholder="Their name"
                  className={`block w-full ${DATE_INPUT_CLASS}`}
                />
              )}
            </div>
          );
        })}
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
