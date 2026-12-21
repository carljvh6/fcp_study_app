"use client";

import { doc, onSnapshot, updateDoc, writeBatch, type WriteBatch } from "firebase/firestore";
import { getDb, userCollection } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import { putPicture } from "@/lib/picture";
import { byDue, nextDue, nextId, type Plan, type Repeat } from "@/lib/due";

/**
 * Life Admin: your own to-do list, where any item can hold a list of its own ("Woolies" → milk,
 * bread). users/{uid}/lifeAdmin/{id}, one document per item, tied together by parentId, for
 * people with the Life Admin module (canUseLife in access/{uid}, see firestore.rules).
 * An item's picture is in users/{uid}/lifePictures/{pictureId}; an item that repeats shares it with its
 * next turns.
 * Writes aren't awaited for the server, so it also works without signal.
 */

export type StoredLifeItem = {
  text: string;
  /** The item whose list this is in, or null at the top. */
  parentId: string | null;
  /** YYYY-MM-DD. Only for items at the top: what's in a list goes by the date of the item it's under. */
  due: string | null;
  /** How often it comes back: ticking it off adds the next one, with its list. */
  repeat?: Repeat | null;
  /** Once ticked off: the id of the next one it added. */
  nextId?: string | null;
  pictureId?: string | null;
  createdAt: string;
  doneAt: string | null;
};
export type LifeItem = StoredLifeItem & { id: string; items: LifeItem[] };

/** How deep lists go: an item, its list, and one more. */
export const MAX_DEPTH = 3;

const LIFE = "lifeAdmin";
const itemDoc = (id: string) => doc(userCollection(LIFE), id);
const PICTURES = "lifePictures";
const pictureDoc = (id: string) => doc(userCollection(PICTURES), id);
export const picturePath = (id: string) => pictureDoc(id).path;
const now = () => new Date().toISOString();
const logFailure = (what: string) => (err: unknown) => console.warn(`Firestore: couldn't ${what}:`, err);

/** To do first, soonest first, then what's done, latest first. */
const sortItems = (items: LifeItem[]) => 
  items.sort((a, b) => (a.doneAt && b.doneAt ? b.doneAt.localeCompare(a.doneAt) : Number(!!a.doneAt) - Number(!!b.doneAt) || byDue(a, b)));

function toTree(rows: (StoredLifeItem & { id: string })[]): LifeItem[] {
  const all = new Map(rows.map((r) => [r.id, { ...r, items: [] as LifeItem[] }]));
  const top: LifeItem[] = [];
  for (const item of all.values()) {
    // An item whose parent was deleted elsewhere shows at the top rather than vanishing.
    const parent = all.get(item.parentId ?? "");
    if (parent) {
      // Items in lists could have a date of their own until 21 December 2026.
      item.due = null;
      item.repeat = null;
    }
    (parent?.items ?? top).push(item);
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

export async function addLifeItem(text: string, plan: Plan, parentId: string | null, picture: Blob | null) {
  const batch = writeBatch(getDb());
  const pictureId = picture ? doc(userCollection(PICTURES)).id : null;
  if (picture && pictureId) await putPicture(batch, pictureDoc(pictureId), picture);
  const item: StoredLifeItem = { text: text.trim().slice(0, 500) || "Picture", parentId, ...plan, pictureId, createdAt: now(), doneAt: null };
  batch.set(doc(userCollection(LIFE)), item);
  batch.commit().catch(logFailure("add the item"));
}

export function updateLifeItem(id: string, changes: { text?: string; plan?: Plan }) {
  const patch: Partial<StoredLifeItem> = {};
  if (changes.text !== undefined) patch.text = changes.text.trim().slice(0, 500);
  if (changes.plan) Object.assign(patch, changes.plan);
  updateDoc(itemDoc(id), patch).catch(logFailure("update the item"));
}

/** Every item in a tree of lists. */
const flatten = (items: LifeItem[]): LifeItem[] => items.flatMap((i) => [i, ...flatten(i.items)]);

/** Delete an item, its list, and the pictures nothing else uses. */
function deleteTree(batch: WriteBatch, item: LifeItem, all: LifeItem[]) {
  const gone = flatten([item]);
  const goneIds = new Set(gone.map((i) => i.id));
  const inUse = new Set(flatten(all).filter((i) => !goneIds.has(i.id)).map((i) => i.pictureId));
  gone.forEach((i) => batch.delete(itemDoc(i.id)));
  new Set(gone.map((i) => i.pictureId)).forEach((id) => id && !inUse.has(id) && batch.delete(pictureDoc(id)));
}

/** Give an item a (new) picture, or take it away (null). */
export async function setLifePicture(item: LifeItem, picture: Blob | null, all: LifeItem[]) {
  const batch = writeBatch(getDb());
  const pictureId = picture ? doc(userCollection(PICTURES)).id : null;
  if (picture && pictureId) await putPicture(batch, pictureDoc(pictureId), picture);
  const old = item.pictureId;
  if (old && !flatten(all).some((i) => i.id !== item.id && i.pictureId === old)) batch.delete(pictureDoc(old));
  batch.update(itemDoc(item.id), { pictureId });
  batch.commit().catch(logFailure("save the picture"));
}

/**
 * Tick an item off, or untick it. Ticking off one that repeats adds its next turn, with a fresh copy
 * of its list; unticking takes that away again. `all` is the whole list, as useLifeItems gives it.
 */
export function setLifeDone(item: LifeItem, done: boolean, all: LifeItem[]) {
  const batch = writeBatch(getDb());
  const patch: Partial<StoredLifeItem> = { doneAt: done ? now() : null };
  if (done && item.repeat) {
    const due = nextDue(item.due, item.repeat);
    const copy = (from: LifeItem, parentId: string | null) => {
      const id = nextId(from.id, from === item ? due : `list-${due}`);
      const stored: StoredLifeItem = { text: from.text, parentId, due: from === item ? due : null, repeat: from.repeat ?? null, pictureId: from.pictureId ?? null, createdAt: from.createdAt, doneAt: null };
      batch.set(itemDoc(id), stored);
      // Something in the list that used to repeat by itself is in there once per turn: copy only the latest.
      from.items.filter((i) => !i.nextId).forEach((i) => copy(i, id));
      return id;
    };
    patch.nextId = copy(item, item.parentId);
  } else if (!done && item.nextId) {
    patch.nextId = null;
    // Unless the next one has been done too.
    const next = flatten(all).find((i) => i.id === item.nextId && !i.doneAt);
    if (next) deleteTree(batch, next, all);
  }
  batch.update(itemDoc(item.id), patch);
  batch.commit().catch(logFailure("update the item"));
}

/** Deletes the item and everything in its list. */
export function deleteLifeItem(item: LifeItem, all: LifeItem[]) {
  const batch = writeBatch(getDb());
  deleteTree(batch, item, all);
  batch.commit().catch(logFailure("delete the item"));
}
