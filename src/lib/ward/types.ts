import type { Added, Deleted } from "./firms";
import { byDue, dayOf, formatBirth, isFor, today, type Repeat } from "@/lib/due";

/** Ward Management: patients on a board by ward, each with the ward work still to do. */

export type WorkKind = "bloods" | "radiology" | "procedure" | "discharge" | "other";

/** common: to tick when adding work, besides typing. */
export const WORK_KINDS: { kind: WorkKind; label: string; icon: string; placeholder: string; common?: string[] }[] = [
  { kind: "bloods", label: "Bloods", icon: "🩸", placeholder: "Other bloods, e.g. CRP", common: ["FBC", "U&E", "CMP", "LFT", "Blood Cultures", "ABG", "VBG"] },
  { kind: "radiology", label: "Radiology", icon: "🩻", placeholder: "Other radiology, e.g. CT chest", common: ["CXR", "CTB"] },
  { kind: "procedure", label: "Procedures", icon: "💉", placeholder: "Other procedure, e.g. Bone marrow", common: ["LP", "Pleural tap", "Ascites tap", "ECG"] },
  { kind: "discharge", label: "Discharge", icon: "🏠", placeholder: "Something else, e.g. TTO script", common: ["Prep discharge", "Do discharge"] },
  { kind: "other", label: "Other", icon: "📝", placeholder: "e.g. Refer to physio" },
];

/** When in the day a procedure has to happen. */
export type Timing = "emergency" | "morning" | "anytime";
export const TIMINGS: { timing: Timing; label: string }[] = [
  { timing: "emergency", label: "Emergency" },
  { timing: "morning", label: "First thing in the morning" },
  { timing: "anytime", label: "Any time throughout the day" },
];

/** What someone is on the ward: who work is for, and what a member of a firm is. */
export type Level = "student" | "intern" | "reg" | "consultant";
export const LEVELS: { level: Level; label: string }[] = [
  { level: "student", label: "Student" },
  { level: "intern", label: "Intern" },
  { level: "reg", label: "Reg" },
  { level: "consultant", label: "Consultant" },
];

/** Who's seeing a patient: a name for each of these, or none. */
export type TeamLevel = Exclude<Level, "consultant">;
export type Team = Partial<Record<TeamLevel, string>>;
export const TEAM_LEVELS = LEVELS.filter((l): l is { level: TeamLevel; label: string } => l.level !== "consultant");

/** What can be ticked about a patient on a ward, most pressing first. */
export type Flag = "sick" | "discharge" | "placement" | "outlier";
export const FLAGS: { flag: Flag; label: string }[] = [
  { flag: "sick", label: "Sick patient" },
  { flag: "discharge", label: "For discharge" },
  { flag: "placement", label: "Awaiting placement" },
  { flag: "outlier", label: "Outlier" },
];

/** One line of the record of something being marked done, that a later change doesn't touch. */
export type DoneLog = {
  what: "done" | "undone" | "changed";
  /** When and by whom this was recorded. by: null if that's not known, from before there was a record. */
  at: string;
  by: string | null;
  uid: string | null;
  /** changed: what it was changed to. done: only if it was filled in afterwards, for another time. */
  doneAt?: string;
  doneBy?: string;
};

export type DoneRecord = {
  /** ISO time it was done: when it was ticked off, unless someone changed it. Null while it's still to do. */
  doneAt: string | null;
  /** Who did it: whoever ticked it off, unless someone changed it. */
  doneBy?: string | null;
  /** What was really marked, when and by whom; oldest first. Missing on work from before 22 December 2026. */
  log?: DoneLog[];
};

/** What has to happen once for every patient. */
export type Check = "clerked" | "reviewed" | "consultant";
/** level: what whoever clerked them is, if that's known. */
export type CheckRecord = DoneRecord & { level?: Level | null };
const CHECKS: { check: Check; label: string }[] = [
  { check: "clerked", label: "Clerked" },
  { check: "reviewed", label: "Reviewed by reg" },
  { check: "consultant", label: "Seen on consultant ward round" },
];

/** When and by whom something that's done was marked so, for the others' notifications. Null if that's not known. */
export const markedDone = ({ doneAt, log }: DoneRecord) => (doneAt && log?.filter((l) => l.what === "done").at(-1)) || null;

export type WorkItem = DoneRecord & {
  id: string;
  kind: WorkKind;
  text: string;
  createdAt: string;
  /** The day it should be done, YYYY-MM-DD (missing on items from before there were due dates). */
  due?: string | null;
  /** Procedures only (missing on ones from before there was a choice). */
  timing?: Timing | null;
  /** Who should do it; null or missing for anyone. */
  level?: Level | null;
  /** How often it comes back: ticking it off adds the next one. */
  repeat?: Repeat | null;
  /** Once ticked off: the id of the next one it added. */
  nextId?: string | null;
  /** Who added it to a firm's list (or moved the patient there), and when. Not for the next turn of work that repeats. */
  added?: Added | null;
  /** Set once it's deleted. */
  deleted?: Deleted | null;
};

/** Work to add, as typed. */
export type NewWork = { kind: WorkKind; text: string; timing: Timing | null; level: Level | null };

/** What's ticked and typed, as work to add: bloods together, as they're taken together; anything else one by one, to tick off separately. */
export function toNewWork(ticked: string[], work: NewWork): NewWork[] {
  const texts = [...ticked, work.text.trim()].filter(Boolean);
  return (work.kind === "bloods" && texts.length > 0 ? [texts.join(", ")] : texts).map((text) => ({ ...work, text }));
}

export type LeftHow = "discharged" | "demised";
/** What happens after a discharge. */
export type FollowUpKind = "clinic" | "mopd" | "results";
export const FOLLOW_UPS: { kind: FollowUpKind; label: string; date: "none" | "needed" | "optional" }[] = [
  { kind: "clinic", label: "Follow up at local clinic as needed", date: "none" },
  { kind: "mopd", label: "Follow up at MOPD", date: "needed" },
  { kind: "results", label: "Phone with results", date: "optional" },
];
/** on: YYYY-MM-DD */
export type FollowUp = DoneRecord & { kind: FollowUpKind; on: string | null };

/** How and on what day (YYYY-MM-DD) a patient left the ward. followUp: only for discharged patients. */
export type Left = { how: LeftHow; on: string; followUp?: FollowUp | null };
/** In the order of their columns, at the right of the board. */
export const LEFT_KINDS: { how: LeftHow; label: string }[] = [
  { how: "discharged", label: "Discharged" },
  { how: "demised", label: "Demised" },
];

/** What the board shows: one kind of work or all (null), work for a student, intern, … or all (null), for today, tomorrow or any day (null). */
export type WorkFilter = { kind: WorkKind | null; level: Level | null; day: "today" | "tomorrow" | null };

/** Whether the board shows this work, whatever its day. */
export const isKind = (w: WorkItem, { kind, level }: WorkFilter) => (!kind || w.kind === kind) && (!level || w.level === level);

/** Whether the board shows this work. Of what's done, a day only has what was done that day. */
export function inFilter(w: WorkItem, filter: WorkFilter) {
  const { day } = filter;
  if (!isKind(w, filter)) return false;
  if (!day) return true;
  return w.doneAt ? day === "today" && dayOf(w.doneAt) === today() : isFor(day, w);
}

/** A discharged patient's follow-up that someone still has to do: not the clinic, which is as needed. */
export function openFollowUp(p: Patient) {
  const followUp = p.left?.followUp;
  return followUp && followUp.kind !== "clinic" && !followUp.doneAt ? followUp : null;
}

/**
 * Whether the board shows a discharged patient under this filter: on the day of their follow-up (today
 * also has late ones, ones without a date, and what was done today), with all their work.
 */
export function followUpInFilter(p: Patient, filter: WorkFilter) {
  const { kind, level, day } = filter;
  if ((kind || level) && !p.work.some((w) => !w.doneAt && isKind(w, filter))) return false;
  const open = openFollowUp(p);
  if (open) return !day || isFor(day, { due: open.on });
  const doneAt = p.left?.followUp?.doneAt;
  return day === "today" && !!doneAt && dayOf(doneAt) === today();
}

/** Whose list a patient is on: a firm's id, or null for your own. */
export type ListId = string | null;

/** addedBy: only in a firm's list. */
export type PatientPicture = { id: string; addedAt: string; addedBy: string | null };

/** users/{uid}/wardPatients/{id} (your own) or firms/{firmId}/patients/{id} in Firestore. */
export type StoredPatient = {
  firstName: string;
  surname: string;
  folderNumber: string;
  /** YYYY-MM-DD, if it was filled in. */
  birthDate?: string | null;
  ward: string;
  /** The picture itself is in its own document (see sticker.ts). Changes whenever it's replaced. */
  stickerAt: string | null;
  /** Keyed by id, so ticking items off on two devices at once can't overwrite each other. */
  work: Record<string, Omit<WorkItem, "id">>;
  /** More pictures, by id; like the sticker, each is in its own document. */
  pictures?: Record<string, Omit<PatientPicture, "id">>;
  /** Missing until someone fills it in. */
  team?: Team;
  /** A few words about them. */
  description?: string;
  /** What's ticked. Missing: not. */
  flags?: Partial<Record<Flag, boolean>>;
  /** Missing ones: not done. */
  checks?: Partial<Record<Check, CheckRecord>>;
  /** By day (YYYY-MM-DD): whether they were seen that day, when and by whom. Missing days: not seen. */
  seen?: Record<string, DoneRecord>;
  createdAt: string;
  /** When they were moved to this list from another: what was done before is no news here. */
  movedAt?: string;
  /** null while they're on a ward. */
  left?: Left | null;
  /** Typed in when they left. Kept when they're put back on their ward, for the next time. */
  leftNotes?: string;
  /** Older patients: the ISO time they were discharged, from before there was `left`. */
  dischargedAt?: string | null;
  /** Set once the patient is deleted, with everything of theirs. */
  deleted?: Deleted | null;
};

export type Patient = Omit<StoredPatient, "work" | "pictures" | "left" | "dischargedAt"> & {
  id: string;
  work: WorkItem[];
  /** Deleted work, latest first; not in `work`. */
  deletedWork: WorkItem[];
  /** Latest first. */
  pictures: PatientPicture[];
  left: Left | null;
};

export type PatientDetails = Pick<StoredPatient, "firstName" | "surname" | "folderNumber" | "birthDate" | "ward">;

export const patientName = (p: Pick<PatientDetails, "firstName" | "surname">) =>
  [p.surname, p.firstName].filter(Boolean).join(", ") || "No name (see sticker)";

/** Their birthdate and age: on this day, or on the day they died. Null if it wasn't filled in. */
export const describeBirth = (p: Pick<Patient, "birthDate" | "left">, day: string) =>
  p.birthDate ? formatBirth(p.birthDate, p.left?.how === "demised" ? p.left.on : day) : null;

export const flagsOf = ({ flags }: Pick<Patient, "flags">) => FLAGS.filter(({ flag }) => flags?.[flag]);

/** The checks for this patient, done or not. The reg only has to review them if a student or intern clerked them. */
export function checksOf({ checks }: Pick<Patient, "checks">) {
  const clerked = checks?.clerked;
  const review = !!clerked?.doneAt && (clerked.level === "student" || clerked.level === "intern");
  return CHECKS.filter(({ check }) => check !== "reviewed" || review).map((c) => ({ ...c, record: checks?.[c.check] ?? ({ doneAt: null } as CheckRecord) }));
}

/** The days a patient was seen, latest first. */
export const seenDays = ({ seen }: Pick<Patient, "seen">) =>
  Object.entries(seen ?? {})
    .flatMap(([day, { doneAt, ...record }]) => (doneAt ? [{ day, doneAt, ...record }] : []))
    .sort((a, b) => b.day.localeCompare(a.day));

/** Emergencies before everything else, whatever their date. */
const urgency = (w: WorkItem) => Number(w.timing !== "emergency");
/** On the same day, first thing in the morning before the rest. */
const inDay = (w: WorkItem) => Number(w.timing !== "morning");

const byUrgencyThenDue = (a: WorkItem, b: WorkItem) =>
  urgency(a) - urgency(b) || (a.due ?? "9999").localeCompare(b.due ?? "9999") || inDay(a) - inDay(b) || byDue(a, b);

/** To do first, emergencies and then soonest due first; then what's done, latest first. */
export function sortWork(work: WorkItem[]) {
  return [...work].sort((a, b) => (a.doneAt && b.doneAt ? b.doneAt.localeCompare(a.doneAt) : Number(!!a.doneAt) - Number(!!b.doneAt) || byUrgencyThenDue(a, b)));
}

/** A patient's work as it's stored, apart from what's deleted. */
export function toWork(stored: StoredPatient["work"] | undefined): Pick<Patient, "work" | "deletedWork"> {
  const all = Object.entries(stored ?? {}).map(([id, item]): WorkItem => ({ id, ...item }));
  return {
    work: sortWork(all.filter((w) => !w.deleted)),
    deletedWork: all.filter((w) => w.deleted).sort((a, b) => b.deleted!.at.localeCompare(a.deleted!.at)),
  };
}

/** The name as typed, or the existing ward it matches ("ward d4" goes in "Ward D4"). */
export function matchWard(typed: string, wards: string[]) {
  const clean = typed.trim().replace(/\s+/g, " ").slice(0, 100);
  return wards.find((w) => w.toLowerCase() === clean.toLowerCase()) ?? clean;
}

export const wardsOf = (patients: Patient[]) =>
  [...new Set(patients.map((p) => p.ward))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
