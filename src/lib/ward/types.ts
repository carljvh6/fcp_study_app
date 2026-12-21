import { byDue, dayOf, isFor, today, type Repeat } from "@/lib/due";

/** Ward Management: patients on a board by ward, each with the ward work still to do. */

export type WorkKind = "bloods" | "radiology" | "procedure" | "other";

export const WORK_KINDS: { kind: WorkKind; label: string; icon: string; placeholder: string }[] = [
  { kind: "bloods", label: "Bloods", icon: "🩸", placeholder: "e.g. FBC, U&E, CRP" },
  { kind: "radiology", label: "Radiology", icon: "🩻", placeholder: "e.g. Book CT chest" },
  { kind: "procedure", label: "Procedures", icon: "💉", placeholder: "e.g. Lumbar puncture" },
  { kind: "other", label: "Other", icon: "📝", placeholder: "e.g. Refer to physio" },
];

/** When in the day a procedure has to happen. */
export type Timing = "emergency" | "morning" | "anytime";
export const TIMINGS: { timing: Timing; label: string }[] = [
  { timing: "emergency", label: "Emergency" },
  { timing: "morning", label: "First thing in the morning" },
  { timing: "anytime", label: "Any time throughout the day" },
];

export type WorkItem = {
  id: string;
  kind: WorkKind;
  text: string;
  createdAt: string;
  /** The day it should be done, YYYY-MM-DD (missing on items from before there were due dates). */
  due?: string | null;
  /** Procedures only (missing on ones from before there was a choice). */
  timing?: Timing | null;
  /** How often it comes back: ticking it off adds the next one. */
  repeat?: Repeat | null;
  /** Once ticked off: the id of the next one it added. */
  nextId?: string | null;
  /** ISO time it was ticked off, or null while it's still to do. */
  doneAt: string | null;
  /** Who ticked it off, for lists shared by a firm. */
  doneBy?: string | null;
};

export type LeftHow = "discharged" | "demised";
/** How and on what day (YYYY-MM-DD) a patient left the ward. */
export type Left = { how: LeftHow; on: string };
/** In the order of their columns, at the right of the board. */
export const LEFT_KINDS: { how: LeftHow; label: string }[] = [
  { how: "discharged", label: "Discharged" },
  { how: "demised", label: "Demised" },
];

/** What the board shows: one kind of work or all (null), for today, tomorrow or any day (null). */
export type WorkFilter = { kind: WorkKind | null; day: "today" | "tomorrow" | null };

/** Whether the board shows this work. Of what's done, a day only has what was done that day. */
export function inFilter(w: WorkItem, { kind, day }: WorkFilter) {
  if (kind && w.kind !== kind) return false;
  if (!day) return true;
  return w.doneAt ? day === "today" && dayOf(w.doneAt) === today() : isFor(day, w);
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
  ward: string;
  /** The picture itself is in its own document (see sticker.ts). Changes whenever it's replaced. */
  stickerAt: string | null;
  /** Keyed by id, so ticking items off on two devices at once can't overwrite each other. */
  work: Record<string, Omit<WorkItem, "id">>;
  /** More pictures, by id; like the sticker, each is in its own document. */
  pictures?: Record<string, Omit<PatientPicture, "id">>;
  createdAt: string;
  /** null while they're on a ward. */
  left?: Left | null;
  /** Older patients: the ISO time they were discharged, from before there was `left`. */
  dischargedAt?: string | null;
};

export type Patient = Omit<StoredPatient, "work" | "pictures" | "left" | "dischargedAt"> & {
  id: string;
  work: WorkItem[];
  /** Latest first. */
  pictures: PatientPicture[];
  left: Left | null;
};

export type PatientDetails = Pick<StoredPatient, "firstName" | "surname" | "folderNumber" | "ward">;

export const patientName = (p: Pick<PatientDetails, "firstName" | "surname">) =>
  [p.surname, p.firstName].filter(Boolean).join(", ") || "No name (see sticker)";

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

/** The name as typed, or the existing ward it matches ("ward d4" goes in "Ward D4"). */
export function matchWard(typed: string, wards: string[]) {
  const clean = typed.trim().replace(/\s+/g, " ").slice(0, 100);
  return wards.find((w) => w.toLowerCase() === clean.toLowerCase()) ?? clean;
}

export const wardsOf = (patients: Patient[]) =>
  [...new Set(patients.map((p) => p.ward))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
