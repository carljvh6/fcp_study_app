"use client";

import { arrayUnion, collection, deleteField, doc, FieldPath, onSnapshot, updateDoc, writeBatch } from "firebase/firestore";
import { currentUid, getDb, userCollection } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import { addedNow, deletedNow, myName } from "./firms";
import { loadPicture, putPicture } from "@/lib/picture";
import { tellDone, tellWork } from "@/lib/push/tell";
import { FOLLOW_UP } from "@/lib/push/types";
import { patientPictureDoc, patientPicturePath, putSticker, removeSticker, stickerPath } from "./sticker";
import { dayOf, nextDue, nextId, type Plan } from "@/lib/due";
import { toWork, type Check, type DoneLog, type DoneRecord, type Flag, type FollowUp, type Left, type Level, type NewWork, type ListId, type Patient, type PatientDetails, type StoredPatient, type Team, type Timing, type WorkItem } from "./types";

/**
 * Patient lists: your own (users/{uid}/wardPatients) and one per firm (firms/{firmId}/patients), for people with the Ward Management module
 * (canUseWard in access/{uid}, see firestore.rules). Nobody else sees
 * your own list; a firm's list is shared by its members (firms.ts).
 * Writes aren't awaited for the server, so everything also works without signal.
 */

const patientsOf = (list: ListId) => (list ? collection(getDb(), "firms", list, "patients") : userCollection("wardPatients"));
const patientDoc = (list: ListId, id: string) => doc(patientsOf(list), id);
/** Characters of notes about a discharge. */
export const MAX_NOTES = 5000;
export const MAX_DESCRIPTION = 500;

const now = () => new Date().toISOString();
const logFailure = (what: string) => (err: unknown) => console.warn(`Firestore: couldn't ${what}:`, err);

/** Every patient on a list, discharged, demised and deleted ones too, in the order they were added. */
export const usePatients = (list: ListId) => useLive<Patient[]>((next, fail) => watchPatients(list, next, fail), [list]);

export function watchPatients(list: ListId, next: (patients: Patient[]) => void, fail: (error: Error) => void) {
  return onSnapshot(
    patientsOf(list),
    (snap) =>
      next(
        snap.docs
          .map((d) => {
            const { dischargedAt, ...data } = d.data() as StoredPatient;
            const pictures = Object.entries(data.pictures ?? {})
              .map(([id, picture]) => ({ id, ...picture }))
              .sort((a, b) => b.addedAt.localeCompare(a.addedAt));
            const left = data.left ?? (dischargedAt ? { how: "discharged" as const, on: dayOf(dischargedAt) } : null);
            return { ...data, id: d.id, ...toWork(data.work), pictures, left };
          })
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      ),
    fail,
  );
}

const cleanDetails = (d: PatientDetails): PatientDetails => ({
  firstName: d.firstName.trim().slice(0, 100),
  surname: d.surname.trim().slice(0, 100),
  folderNumber: d.folderNumber.trim().slice(0, 50),
  birthDate: d.birthDate || null,
  ward: d.ward,
});

const newPatient = (details: PatientDetails, stickerAt: string | null, createdAt = now()): StoredPatient => ({ ...cleanDetails(details), stickerAt, work: {}, createdAt, left: null });

/** Returns the new patient's id. */
export async function addPatient(list: ListId, details: PatientDetails, sticker: Blob | null): Promise<string> {
  const ref = doc(patientsOf(list));
  const batch = writeBatch(getDb());
  if (sticker) await putSticker(batch, list, ref.id, sticker);
  batch.set(ref, newPatient(details, sticker ? now() : null));
  batch.commit().catch(logFailure("save the patient"));
  return ref.id;
}

/** All of them or, if it fails, none. They stay in this order. */
export function addPatients(list: ListId, patients: PatientDetails[]) {
  const batch = writeBatch(getDb());
  const at = Date.now();
  patients.forEach((details, i) => batch.set(doc(patientsOf(list)), newPatient(details, null, new Date(at + i).toISOString())));
  batch.commit().catch(logFailure("save the patients"));
}

/** sticker: a new picture, null to remove it, or undefined to leave it as it is. */
export async function updatePatient(list: ListId, id: string, details: PatientDetails, sticker?: Blob | null) {
  const batch = writeBatch(getDb());
  if (sticker) await putSticker(batch, list, id, sticker);
  else if (sticker === null) removeSticker(batch, list, id);
  batch.update(patientDoc(list, id), {
    ...cleanDetails(details),
    ...(sticker === undefined ? {} : { stickerAt: sticker ? now() : null }),
  });
  batch.commit().catch(logFailure("update the patient"));
}

/** Set who's seeing a patient. */
export function setTeam(list: ListId, id: string, team: Team) {
  updateDoc(patientDoc(list, id), { team }).catch(logFailure("update who's seeing the patient"));
}

export function setDescription(list: ListId, id: string, description: string) {
  updateDoc(patientDoc(list, id), { description: description.trim().slice(0, MAX_DESCRIPTION) }).catch(logFailure("update the description"));
}

export function setFlag(list: ListId, id: string, flag: Flag, on: boolean) {
  updateDoc(patientDoc(list, id), new FieldPath("flags", flag), on).catch(logFailure("update the patient"));
}

/** Put a patient in this ward (back on the board, if they had left). */
export function movePatient(list: ListId, id: string, ward: string) {
  updateDoc(patientDoc(list, id), { ward, left: null, dischargedAt: null }).catch(logFailure("move the patient"));
}

/**
 * Mark a patient discharged or demised, or put them back on their ward (null). `work`: to add, for the
 * day of their follow-up. If that day changes, the work that was for it moves along. `notes`: about the
 * discharge; missing to leave them as they are.
 */
export function setLeft(list: ListId, patient: Patient, left: Left | null, work: NewWork[] = [], notes?: string) {
  const before = patient.left?.followUp?.on;
  const on = left?.followUp?.on ?? null;
  const added = work.map((w) => ({ id: doc(patientsOf(list)).id, w }));
  const changes: unknown[] = added.flatMap(({ id, w }, at) => [new FieldPath("work", id), newItem(list, w, { due: on, repeat: null }, at)]);
  if (before && on && before !== on) {
    for (const w of patient.work) if (!w.doneAt && w.due === before) changes.push(new FieldPath("work", w.id, "due"), on);
  }
  if (notes !== undefined) changes.push("leftNotes", notes.trim().slice(0, MAX_NOTES));
  const saved = tellWork(list, patient.id, added.map((a) => a.id));
  updateDoc(patientDoc(list, patient.id), "left", left, "dischargedAt", null, ...changes)
    .then(saved)
    .catch(logFailure("update the patient"));
}

/**
 * What to save when something is ticked off, unticked, or changed to have been done by someone else or at
 * another time (`change`). Each adds a line to its log; none changes the lines that are there.
 */
function doneFields(record: DoneRecord, change: boolean | { doneAt: string; doneBy: string }) {
  const at = now();
  const by = myName();
  const line = (what: DoneLog["what"]): DoneLog => ({ what, at, by, uid: currentUid() });
  // From before there was a log: when it was ticked off is still in doneAt.
  const before: DoneLog[] = record.doneAt && !record.log?.length ? [{ what: "done", at: record.doneAt, by: record.doneBy ?? null, uid: null }] : [];
  if (typeof change === "object") return { ...change, log: arrayUnion(...before, { ...line(record.doneAt ? "changed" : "done"), ...change }) };
  return change
    ? { doneAt: at, doneBy: by, log: arrayUnion(...before, line("done")) }
    : { doneAt: null, doneBy: null, log: arrayUnion(...before, line("undone")) };
}
const doneChanges = (path: string[], ...args: Parameters<typeof doneFields>) =>
  Object.entries(doneFields(...args)).flatMap(([name, value]) => [new FieldPath(...path, name), value]) as [FieldPath, unknown, ...unknown[]];

/** Tick a follow-up off, untick it, or change who did it and when. */
export function setFollowUpDone(list: ListId, id: string, followUp: FollowUp, change: boolean | { doneAt: string; doneBy: string }) {
  const saved = change === true ? tellDone(list, id, FOLLOW_UP) : undefined;
  updateDoc(patientDoc(list, id), ...doneChanges(["left", "followUp"], followUp, change))
    .then(saved)
    .catch(logFailure("update the follow-up"));
}

/** Mark a patient seen on this day or not, fill it in afterwards, or change who saw them and at what time. */
export function setSeen(list: ListId, patient: Patient, day: string, change: boolean | { doneAt: string; doneBy: string }) {
  const record = patient.seen?.[day] ?? { doneAt: null };
  updateDoc(patientDoc(list, patient.id), ...doneChanges(["seen", day], record, change)).catch(logFailure("update whether the patient was seen"));
}

/**
 * Tick a check, untick it, or change who did it and when. levelOf: what someone is, to keep with who clerked
 * them; for the other checks it gives undefined, which isn't kept.
 */
export function setCheck(list: ListId, patient: Patient, check: Check, change: boolean | { doneAt: string; doneBy: string }, levelOf: (name: string) => Level | null | undefined) {
  const record = patient.checks?.[check] ?? { doneAt: null };
  const doneBy = typeof change === "object" ? change.doneBy : change ? myName() : null;
  const level = doneBy === null ? null : levelOf(doneBy);
  const changes: unknown[] = check !== "clerked" || level === undefined || doneBy === record.doneBy ? [] : [new FieldPath("checks", check, "level"), level];
  updateDoc(patientDoc(list, patient.id), ...doneChanges(["checks", check], record, change), ...changes).catch(logFailure("update the patient"));
}

export function setClerkLevel(list: ListId, id: string, level: Level) {
  updateDoc(patientDoc(list, id), new FieldPath("checks", "clerked", "level"), level).catch(logFailure("update who clerked the patient"));
}

/** Change who did work that's ticked off, and when. The log keeps who really ticked it off, and when. */
export function changeWorkDone(list: ListId, patientId: string, item: WorkItem, change: { doneAt: string; doneBy: string }) {
  updateDoc(patientDoc(list, patientId), ...doneChanges(["work", item.id], item, change)).catch(logFailure("update the ward work"));
}

/**
 * Put a patient, with their work and pictures, on another list: a firm's, or your own. Waits for the
 * server, so a patient can't end up on neither list.
 */
export async function moveToList(from: ListId, to: ListId, patient: Patient) {
  const { id, work, deletedWork, pictures, ...details } = patient;
  // Copy the pictures first, one write each: together they could be more than one write can hold.
  if (patient.stickerAt) {
    const batch = writeBatch(getDb());
    await putSticker(batch, to, id, await loadPicture(stickerPath(from, id)));
    await batch.commit();
  }
  for (const picture of pictures) {
    const batch = writeBatch(getDb());
    await putPicture(batch, patientPictureDoc(to, id, picture.id), await loadPicture(patientPicturePath(from, id, picture.id)));
    await batch.commit();
  }
  const stored: StoredPatient = {
    ...details,
    movedAt: now(),
    work: Object.fromEntries([...work, ...deletedWork].map(({ id: workId, ...item }) => [workId, item.doneAt || item.deleted ? item : { ...item, added: addedNow(to) }])),
    pictures: Object.fromEntries(pictures.map(({ id: pictureId, ...picture }) => [pictureId, picture])),
  };
  const batch = writeBatch(getDb());
  batch.set(patientDoc(to, id), stored);
  batch.delete(patientDoc(from, id));
  removeSticker(batch, from, id);
  pictures.forEach((p) => batch.delete(patientPictureDoc(from, id, p.id)));
  const saved = tellWork(to, id, work.flatMap((w) => (w.doneAt ? [] : [w.id])));
  await batch.commit();
  saved();
}

/** Add a picture to a patient (as well as their sticker). */
export async function addPatientPicture(list: ListId, patientId: string, picture: Blob) {
  const id = doc(patientsOf(list)).id;
  const batch = writeBatch(getDb());
  await putPicture(batch, patientPictureDoc(list, patientId, id), picture);
  batch.update(patientDoc(list, patientId), new FieldPath("pictures", id), { addedAt: now(), addedBy: list ? myName() : null });
  batch.commit().catch(logFailure("save the picture"));
}

export function deletePatientPicture(list: ListId, patientId: string, pictureId: string) {
  const batch = writeBatch(getDb());
  batch.delete(patientPictureDoc(list, patientId, pictureId));
  batch.update(patientDoc(list, patientId), new FieldPath("pictures", pictureId), deleteField());
  batch.commit().catch(logFailure("delete the picture"));
}

/** Deletes the patient with everything of theirs, or restores them. */
export function setPatientDeleted(list: ListId, id: string, deleted: boolean) {
  updateDoc(patientDoc(list, id), { deleted: deleted ? deletedNow(list) : null }).catch(logFailure("delete or restore the patient"));
}

/** at: its place among the ones added together, which keeps them in that order. */
const newItem = (list: ListId, { kind, text, timing, level }: NewWork, plan: Plan, at: number): Omit<WorkItem, "id"> => ({
  kind,
  text: text.trim().slice(0, 500),
  ...plan,
  timing,
  level,
  createdAt: new Date(Date.now() + at).toISOString(),
  added: addedNow(list),
  doneAt: null,
});

export function addWork(list: ListId, patientId: string, work: NewWork[], plan: Plan) {
  const added = work.map((w) => ({ id: doc(patientsOf(list)).id, w }));
  const [first, ...more] = added.flatMap(({ id, w }, at): unknown[] => [new FieldPath("work", id), newItem(list, w, plan, at)]);
  if (!first) return;
  const saved = tellWork(list, patientId, added.map((a) => a.id));
  updateDoc(patientDoc(list, patientId), first as FieldPath, more[0], ...more.slice(1))
    .then(saved)
    .catch(logFailure("add the ward work"));
}

/** Tick work off, or untick it. Ticking off work that repeats adds its next turn; unticking takes that away again. */
export function setWorkDone(list: ListId, patient: Patient, item: WorkItem, done: boolean) {
  const field = (name: string) => new FieldPath("work", item.id, name);
  const more: unknown[] = [];
  if (done && item.repeat) {
    const due = nextDue(item.due, item.repeat);
    const id = nextId(item.id, due);
    const next: Omit<WorkItem, "id"> = { kind: item.kind, text: item.text, due, repeat: item.repeat, timing: item.timing ?? null, level: item.level ?? null, createdAt: now(), doneAt: null };
    more.push(field("nextId"), id, new FieldPath("work", id), next);
  } else if (!done && item.nextId) {
    more.push(field("nextId"), null);
    // Unless the next one has been done too.
    if (patient.work.some((w) => w.id === item.nextId && !w.doneAt)) more.push(new FieldPath("work", item.nextId, "deleted"), deletedNow(list));
  }
  const saved = done ? tellDone(list, patient.id, item.id) : undefined;
  updateDoc(patientDoc(list, patient.id), ...doneChanges(["work", item.id], item, done), ...more)
    .then(saved)
    .catch(logFailure("update the ward work"));
}

export function setWorkPlan(list: ListId, patientId: string, workId: string, plan: Plan) {
  updateDoc(patientDoc(list, patientId), new FieldPath("work", workId, "due"), plan.due, new FieldPath("work", workId, "repeat"), plan.repeat).catch(
    logFailure("update the ward work"),
  );
}

export function setWorkTiming(list: ListId, patientId: string, workId: string, timing: Timing) {
  updateDoc(patientDoc(list, patientId), new FieldPath("work", workId, "timing"), timing).catch(logFailure("update the ward work"));
}

export function setWorkLevel(list: ListId, patientId: string, workId: string, level: Level | null) {
  updateDoc(patientDoc(list, patientId), new FieldPath("work", workId, "level"), level).catch(logFailure("update the ward work"));
}

/** Delete work, or restore it. */
export function setWorkDeleted(list: ListId, patientId: string, workId: string, deleted: boolean) {
  updateDoc(patientDoc(list, patientId), new FieldPath("work", workId, "deleted"), deleted ? deletedNow(list) : null).catch(logFailure("delete or restore the ward work"));
}
