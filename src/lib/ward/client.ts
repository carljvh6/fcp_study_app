"use client";

import { collection, deleteField, doc, FieldPath, onSnapshot, updateDoc, writeBatch } from "firebase/firestore";
import { getDb, userCollection } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import { addedNow, myName } from "./firms";
import { loadPicture, putPicture } from "@/lib/picture";
import { tellWork } from "@/lib/push/tell";
import { patientPictureDoc, patientPicturePath, putSticker, removeSticker, stickerPath } from "./sticker";
import { dayOf, nextDue, nextId, type Plan } from "@/lib/due";
import { sortWork, type Left, type NewWork, type ListId, type Patient, type PatientDetails, type StoredPatient, type Timing, type WorkItem, type WorkKind } from "./types";

/**
 * Patient lists: your own (users/{uid}/wardPatients) and one per firm (firms/{firmId}/patients), for people with the Ward Management module
 * (canUseWard in access/{uid}, see firestore.rules). Nobody else sees
 * your own list; a firm's list is shared by its members (firms.ts).
 * Writes aren't awaited for the server, so everything also works without signal.
 */

const patientsOf = (list: ListId) => (list ? collection(getDb(), "firms", list, "patients") : userCollection("wardPatients"));
const patientDoc = (list: ListId, id: string) => doc(patientsOf(list), id);
const now = () => new Date().toISOString();
const logFailure = (what: string) => (err: unknown) => console.warn(`Firestore: couldn't ${what}:`, err);

/** Every patient on a list, discharged and demised ones too, in the order they were added. */
export const usePatients = (list: ListId) => useLive<Patient[]>((next, fail) => watchPatients(list, next, fail), [list]);

export function watchPatients(list: ListId, next: (patients: Patient[]) => void, fail: (error: Error) => void) {
  return onSnapshot(
    patientsOf(list),
    (snap) =>
      next(
        snap.docs
          .map((d) => {
            const { dischargedAt, ...data } = d.data() as StoredPatient;
            const work = Object.entries(data.work ?? {}).map(([id, item]) => ({ id, ...item }));
            const pictures = Object.entries(data.pictures ?? {})
              .map(([id, picture]) => ({ id, ...picture }))
              .sort((a, b) => b.addedAt.localeCompare(a.addedAt));
            const left = data.left ?? (dischargedAt ? { how: "discharged" as const, on: dayOf(dischargedAt) } : null);
            return { ...data, id: d.id, work: sortWork(work), pictures, left };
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
  ward: d.ward,
});

/** Returns the new patient's id. */
export async function addPatient(list: ListId, details: PatientDetails, sticker: Blob | null): Promise<string> {
  const ref = doc(patientsOf(list));
  const batch = writeBatch(getDb());
  if (sticker) await putSticker(batch, list, ref.id, sticker);
  const patient: StoredPatient = {
    ...cleanDetails(details),
    stickerAt: sticker ? now() : null,
    work: {},
    createdAt: now(),
    left: null,
  };
  batch.set(ref, patient);
  batch.commit().catch(logFailure("save the patient"));
  return ref.id;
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

/** Put a patient in this ward (back on the board, if they had left). */
export function movePatient(list: ListId, id: string, ward: string) {
  updateDoc(patientDoc(list, id), { ward, left: null, dischargedAt: null }).catch(logFailure("move the patient"));
}

/**
 * Mark a patient discharged or demised, or put them back on their ward (null). `work`: to add, for the
 * day of their follow-up. If that day changes, the work that was for it moves along.
 */
export function setLeft(list: ListId, patient: Patient, left: Left | null, work: NewWork[] = []) {
  const before = patient.left?.followUp?.on;
  const on = left?.followUp?.on ?? null;
  const added = work.map((w) => ({ id: doc(patientsOf(list)).id, w }));
  const changes: unknown[] = added.flatMap(({ id, w }) => [new FieldPath("work", id), newItem(list, w, { due: on, repeat: null })]);
  if (before && on && before !== on) {
    for (const w of patient.work) if (!w.doneAt && w.due === before) changes.push(new FieldPath("work", w.id, "due"), on);
  }
  const saved = tellWork(list, patient.id, added.map((a) => a.id));
  updateDoc(patientDoc(list, patient.id), "left", left, "dischargedAt", null, ...changes)
    .then(saved)
    .catch(logFailure("update the patient"));
}

export function setFollowUpDone(list: ListId, id: string, done: boolean) {
  updateDoc(patientDoc(list, id), { "left.followUp.doneAt": done ? now() : null }).catch(logFailure("update the follow-up"));
}

/**
 * Put a patient, with their work and pictures, on another list: a firm's, or your own. Waits for the
 * server, so a patient can't end up on neither list.
 */
export async function moveToList(from: ListId, to: ListId, patient: Patient) {
  const { id, work, pictures, ...details } = patient;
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
    work: Object.fromEntries(work.map(({ id: workId, ...item }) => [workId, item.doneAt ? item : { ...item, added: addedNow(to) }])),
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

/** Deletes the patient, their work, their sticker and their pictures for good. */
export function deletePatient(list: ListId, { id, pictures }: Patient) {
  const batch = writeBatch(getDb());
  batch.delete(patientDoc(list, id));
  removeSticker(batch, list, id);
  pictures.forEach((p) => batch.delete(patientPictureDoc(list, id, p.id)));
  batch.commit().catch(logFailure("delete the patient"));
}

const newItem = (list: ListId, { kind, text, timing }: NewWork, plan: Plan): Omit<WorkItem, "id"> => ({
  kind,
  text: text.trim().slice(0, 500),
  ...plan,
  timing,
  createdAt: now(),
  added: addedNow(list),
  doneAt: null,
});

export function addWork(list: ListId, patientId: string, kind: WorkKind, text: string, plan: Plan, timing: Timing | null) {
  const id = doc(patientsOf(list)).id;
  const saved = tellWork(list, patientId, [id]);
  updateDoc(patientDoc(list, patientId), new FieldPath("work", id), newItem(list, { kind, text, timing }, plan))
    .then(saved)
    .catch(logFailure("add the ward work"));
}

/** Tick work off, or untick it. Ticking off work that repeats adds its next turn; unticking takes that away again. */
export function setWorkDone(list: ListId, patient: Patient, item: WorkItem, done: boolean) {
  const field = (name: string) => new FieldPath("work", item.id, name);
  const more: unknown[] = [field("doneBy"), done && list ? myName() : null];
  if (done && item.repeat) {
    const due = nextDue(item.due, item.repeat);
    const id = nextId(item.id, due);
    const next: Omit<WorkItem, "id"> = { kind: item.kind, text: item.text, due, repeat: item.repeat, timing: item.timing ?? null, createdAt: now(), doneAt: null };
    more.push(field("nextId"), id, new FieldPath("work", id), next);
  } else if (!done && item.nextId) {
    more.push(field("nextId"), null);
    // Unless the next one has been done too.
    if (patient.work.some((w) => w.id === item.nextId && !w.doneAt)) more.push(new FieldPath("work", item.nextId), deleteField());
  }
  updateDoc(patientDoc(list, patient.id), field("doneAt"), done ? now() : null, ...more).catch(logFailure("update the ward work"));
}

export function setWorkPlan(list: ListId, patientId: string, workId: string, plan: Plan) {
  updateDoc(patientDoc(list, patientId), new FieldPath("work", workId, "due"), plan.due, new FieldPath("work", workId, "repeat"), plan.repeat).catch(
    logFailure("update the ward work"),
  );
}

export function setWorkTiming(list: ListId, patientId: string, workId: string, timing: Timing) {
  updateDoc(patientDoc(list, patientId), new FieldPath("work", workId, "timing"), timing).catch(logFailure("update the ward work"));
}

export function deleteWork(list: ListId, patientId: string, workId: string) {
  updateDoc(patientDoc(list, patientId), new FieldPath("work", workId), deleteField()).catch(logFailure("delete the ward work"));
}
