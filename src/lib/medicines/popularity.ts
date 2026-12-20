"use client";

import { collection, doc, getDocs, increment, limit, onSnapshot, orderBy, query, setDoc } from "firebase/firestore";
import { getDb, userDoc } from "@/lib/firebase/firestore";
import { serialQueue, useLive } from "@/lib/firebase/useLive";

/**
 * Which medicines people look up, so the Medicines list can put them first:
 *   medicineSearches/{encoded generic}  { name, count }   every user's clicks together (firestore.rules
 *                                                         only let anyone add 1 at a time)
 *   users/{uid}/state/medicineRecent    { names, updatedAt }   your own last clicks, newest first
 */

/** How many of your own recent picks are kept, and put first while you type. */
export const RECENT_LIMIT = 10;
/** The most-searched generics read for ordering; the rest keep their alphabetical place. */
const POPULAR_LIMIT = 500;
/** Picking the same generic again on this device within this long counts once (back and forth on a phone). */
const REPEAT_WINDOW_MS = 10 * 60_000;

const searchDoc = (name: string) => doc(getDb(), "medicineSearches", encodeURIComponent(name));
const recentRef = () => userDoc("state", "medicineRecent");
const queue = serialQueue();
const lastCounted = new Map<string, number>();
let recentNames: string[] = [];

/** Count a pick in everyone's totals and move it to the top of your recent list. */
export function recordMedicinePick(name: string) {
  const now = Date.now();
  if (now - (lastCounted.get(name) ?? 0) > REPEAT_WINDOW_MS) {
    lastCounted.set(name, now);
    setDoc(searchDoc(name), { name, count: increment(1) }, { merge: true }).catch((err) =>
      console.warn("Firestore: couldn't count the medicine search:", err),
    );
  }
  const names = [name, ...recentNames.filter((n) => n !== name)].slice(0, RECENT_LIMIT);
  recentNames = names;
  queue(() => setDoc(recentRef(), { names, updatedAt: new Date().toISOString() })).catch((err) =>
    console.warn("Firestore: couldn't save your recent medicines:", err),
  );
}

/** Your last picks, newest first (live, so another device's picks show up too). */
export function useRecentMedicines(): string[] {
  const live = useLive<string[]>(
    (next, fail) =>
      onSnapshot(
        recentRef(),
        (snap) => {
          const names = ((snap.data()?.names as string[] | undefined) ?? []).slice(0, RECENT_LIMIT);
          recentNames = names;
          next(names);
        },
        fail,
      ),
    [],
  );
  return live.data ?? [];
}

/** Times each generic was picked, by everyone. Read once per visit; an empty map if it can't be read. */
export async function fetchMedicinePopularity(): Promise<Map<string, number>> {
  const snap = await getDocs(query(collection(getDb(), "medicineSearches"), orderBy("count", "desc"), limit(POPULAR_LIMIT)));
  return new Map(snap.docs.map((d) => [d.data().name as string, d.data().count as number]));
}
