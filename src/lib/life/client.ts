"use client";

import { deleteDoc, doc, onSnapshot, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { getDb, userCollection } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import { byDue } from "@/lib/due";

/**
 * Life Admin: your own to-do list, where any item can hold a list of its own ("Woolies" → milk,
 * bread). users/{uid}/lifeAdmin/{id}, one document per item, tied together by parentId, for
 * people with the Life Admin module (canUseLife in access/{uid}, see firestore.rules).
 * Writes aren't awaited for the server, so it also works without signal.
 */

export type StoredLifeItem = {
  text: string;
  /** The item whose list this is in, or null at the top. */
  parentId: string | null;
  /** YYYY-MM-DD */
  due: string | null;
  createdAt: string;
  doneAt: string | null;
};
export type LifeItem = StoredLifeItem & { id: string; items: LifeItem[] };

/** How deep lists go: an item, its list, and one more. */
export const MAX_DEPTH = 3;

const LIFE = "lifeAdmin";
const itemDoc = (id: string) => doc(userCollection(LIFE), id);
const now = () => new Date().toISOString();
const logFailure = (what: string) => (err: unknown) => console.warn(`Firestore: couldn't ${what}:`, err);

/** To do first, soonest first, then what's done. */
const sortItems = (items: LifeItem[]) => items.sort((a, b) => Number(!!a.doneAt) - Number(!!b.doneAt) || byDue(a, b));

function toTree(rows: (StoredLifeItem & { id: string })[]): LifeItem[] {
  const all = new Map(rows.map((r) => [r.id, { ...r, items: [] as LifeItem[] }]));
  const top: LifeItem[] = [];
  for (const item of all.values()) {
    // An item whose parent was deleted elsewhere shows at the top rather than vanishing.
    (all.get(item.parentId ?? "")?.items ?? top).push(item);
  }
  all.forEach((item) => sortItems(item.items));
  return sortItems(top);
}

export function useLifeItems() {
  return useLive<LifeItem[]>(
    (next, fail) =>
      onSnapshot(userCollection(LIFE), (snap) => next(toTree(snap.docs.map((d) => ({ id: d.id, ...(d.data() as StoredLifeItem) })))), fail),
    [],
  );
}

export function addLifeItem(text: string, due: string | null, parentId: string | null) {
  const item: StoredLifeItem = { text: text.trim().slice(0, 500), parentId, due, createdAt: now(), doneAt: null };
  setDoc(doc(userCollection(LIFE)), item).catch(logFailure("add the item"));
}

export function updateLifeItem(id: string, changes: { text?: string; due?: string | null; done?: boolean }) {
  const patch: Partial<StoredLifeItem> = {};
  if (changes.text !== undefined) patch.text = changes.text.trim().slice(0, 500);
  if (changes.due !== undefined) patch.due = changes.due;
  if (changes.done !== undefined) patch.doneAt = changes.done ? now() : null;
  updateDoc(itemDoc(id), patch).catch(logFailure("update the item"));
}

/** Deletes the item and everything in its list. */
export function deleteLifeItem(item: LifeItem) {
  if (item.items.length === 0) {
    deleteDoc(itemDoc(item.id)).catch(logFailure("delete the item"));
    return;
  }
  const batch = writeBatch(getDb());
  const remove = (i: LifeItem) => {
    batch.delete(itemDoc(i.id));
    i.items.forEach(remove);
  };
  remove(item);
  batch.commit().catch(logFailure("delete the list"));
}
