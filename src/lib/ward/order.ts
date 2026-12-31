"use client";

import { onSnapshot, setDoc } from "firebase/firestore";
import { userDoc } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import type { ListId, Patient } from "./types";

/**
 * The order you dragged the patients of a list in: ids, for all its wards together. Everyone has their own,
 * also for a firm's list. Below wardPatients, for the same access rule, but not in it: it's no patient.
 */
const orderDoc = (list: ListId) => userDoc("wardPatients", "_", "order", list ?? "own");

export const usePatientOrder = (list: ListId) =>
  useLive<string[]>((next, fail) => onSnapshot(orderDoc(list), (snap) => next((snap.data()?.ids as string[] | undefined) ?? []), fail), [list]);

/** As you dragged them; those you didn't, such as new ones, stay after them as they were. */
export function inOrder(patients: Patient[], ids: string[]): Patient[] {
  const places = new Map(ids.map((id, at) => [id, at]));
  const place = (p: Patient) => places.get(p.id) ?? ids.length;
  return [...patients].sort((a, b) => place(a) - place(b));
}

/**
 * Put a patient before another one, or after all of these (null). `shown`: the ones you see in that ward now;
 * with a filter, the others keep their places. `patients`: the whole list, in order.
 */
export function placePatient(list: ListId, id: string, before: string | null, shown: Patient[], patients: Patient[]) {
  const ids = patients.flatMap((p) => (p.id === id ? [] : [p.id]));
  const last = shown.filter((p) => p.id !== id).at(-1);
  const at = before ? ids.indexOf(before) : last ? ids.indexOf(last.id) + 1 : ids.length;
  setDoc(orderDoc(list), { ids: [...ids.slice(0, at), id, ...ids.slice(at)] }).catch((err: unknown) => console.warn("Firestore: couldn't save the order of the patients:", err));
}
