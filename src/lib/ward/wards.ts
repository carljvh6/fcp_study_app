"use client";

import { increment, onSnapshot, setDoc } from "firebase/firestore";
import { userCollection, userDoc } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import type { Patient } from "./types";

/**
 * The wards you've used, to choose from: users/{uid}/wardNames/{key}, with how often you chose each.
 * They stay after their patients are deleted, and count for your own list and your firms' together.
 */

type WardName = { name: string; count: number };

const keyOf = (ward: string) => `w_${encodeURIComponent(ward.toLowerCase())}`;

export function useWardNames() {
  return useLive<WardName[]>(
    (next, fail) => onSnapshot(userCollection("wardNames"), (snap) => next(snap.docs.map((d) => d.data() as WardName)), fail),
    [],
  );
}

/** Count a ward as chosen once more. */
export function rememberWard(ward: string) {
  setDoc(userDoc("wardNames", keyOf(ward)), { name: ward, count: increment(1) }, { merge: true }).catch((err: unknown) =>
    console.warn("Firestore: couldn't remember the ward:", err),
  );
}

/** Every ward used before, by you or on this list, the most common first. */
export function rankWards(remembered: WardName[], patients: Patient[]): string[] {
  const onList = new Map<string, WardName>();
  for (const { ward } of patients) {
    const key = keyOf(ward);
    onList.set(key, { name: ward, count: (onList.get(key)?.count ?? 0) + 1 });
  }
  const all = new Map(remembered.map((w) => [keyOf(w.name), w]));
  // The larger of the two, not the sum: your own patients are in both.
  for (const [key, w] of onList) all.set(key, { name: w.name, count: Math.max(w.count, all.get(key)?.count ?? 0) });
  return [...all.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, undefined, { numeric: true })).map((w) => w.name);
}
