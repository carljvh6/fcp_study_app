"use client";

import { deleteField, doc, FieldPath, onSnapshot, updateDoc, writeBatch } from "firebase/firestore";
import { getDb, userCollection, userDoc } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import { putSticker, removeSticker } from "./sticker";
import { sortWork, type Patient, type PatientDetails, type StoredPatient, type WorkKind } from "./types";

/**
 * The ward list: users/{uid}/wardPatients/{id}, for people with the Ward Management module
 * (canUseWard in access/{uid}, see firestore.rules). Everyone has their own list, nobody sees another's.
 * Writes aren't awaited for the server, so everything also works without signal.
 */

const PATIENTS = "wardPatients";
const now = () => new Date().toISOString();
const logFailure = (what: string) => (err: unknown) => console.warn(`Firestore: couldn't ${what}:`, err);

/** Every patient, discharged ones too, in the order they were added. */
export function usePatients() {
  return useLive<Patient[]>(
    (next, fail) =>
      onSnapshot(
        userCollection(PATIENTS),
        (snap) =>
          next(
            snap.docs
              .map((d) => {
                const data = d.data() as StoredPatient;
                const work = Object.entries(data.work ?? {}).map(([id, item]) => ({ id, ...item }));
                return { ...data, id: d.id, work: sortWork(work) };
              })
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
          ),
        fail,
      ),
    [],
  );
}

const cleanDetails = (d: PatientDetails): PatientDetails => ({
  firstName: d.firstName.trim().slice(0, 100),
  surname: d.surname.trim().slice(0, 100),
  folderNumber: d.folderNumber.trim().slice(0, 50),
  ward: d.ward,
});

/** Returns the new patient's id. */
export async function addPatient(details: PatientDetails, sticker: Blob | null): Promise<string> {
  const ref = doc(userCollection(PATIENTS));
  const batch = writeBatch(getDb());
  if (sticker) await putSticker(batch, ref.id, sticker);
  const patient: StoredPatient = {
    ...cleanDetails(details),
    stickerAt: sticker ? now() : null,
    work: {},
    createdAt: now(),
    dischargedAt: null,
  };
  batch.set(ref, patient);
  batch.commit().catch(logFailure("save the patient"));
  return ref.id;
}

/** sticker: a new picture, null to remove it, or undefined to leave it as it is. */
export async function updatePatient(id: string, details: PatientDetails, sticker?: Blob | null) {
  const batch = writeBatch(getDb());
  if (sticker) await putSticker(batch, id, sticker);
  else if (sticker === null) removeSticker(batch, id);
  batch.update(userDoc(PATIENTS, id), {
    ...cleanDetails(details),
    ...(sticker === undefined ? {} : { stickerAt: sticker ? now() : null }),
  });
  batch.commit().catch(logFailure("update the patient"));
}

export function movePatient(id: string, ward: string) {
  updateDoc(userDoc(PATIENTS, id), { ward }).catch(logFailure("move the patient"));
}

export function setDischarged(id: string, discharged: boolean) {
  updateDoc(userDoc(PATIENTS, id), { dischargedAt: discharged ? now() : null }).catch(logFailure("update the patient"));
}

/** Deletes the patient, their work and their sticker for good. */
export function deletePatient(id: string) {
  const batch = writeBatch(getDb());
  batch.delete(userDoc(PATIENTS, id));
  removeSticker(batch, id);
  batch.commit().catch(logFailure("delete the patient"));
}

export function addWork(patientId: string, kind: WorkKind, text: string) {
  const id = doc(userCollection(PATIENTS)).id;
  const item = { kind, text: text.trim().slice(0, 500), createdAt: now(), doneAt: null };
  updateDoc(userDoc(PATIENTS, patientId), new FieldPath("work", id), item).catch(logFailure("add the ward work"));
}

export function setWorkDone(patientId: string, workId: string, done: boolean) {
  updateDoc(userDoc(PATIENTS, patientId), new FieldPath("work", workId, "doneAt"), done ? now() : null).catch(
    logFailure("update the ward work"),
  );
}

export function deleteWork(patientId: string, workId: string) {
  updateDoc(userDoc(PATIENTS, patientId), new FieldPath("work", workId), deleteField()).catch(logFailure("delete the ward work"));
}
