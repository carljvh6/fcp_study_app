"use client";

import { deleteDoc, doc, onSnapshot, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { getDb } from "@/lib/firebase/firestore";
import { addedNow, deletedNow } from "@/lib/ward/firms";
import { useLive } from "@/lib/firebase/useLive";
import { putPicture } from "@/lib/picture";
import { tellItem } from "@/lib/push/tell";
import { byDue, nextDue, nextId, type Plan } from "@/lib/due";
import { flatten, flattenAll, itemDoc, itemsOf, pictureDoc, picturesOf, type Changed, type LifeItem, type ListId, type StoredLifeItem } from "./items";
import { moveItem, watchSharedLists, type SharedList, type SharedRows } from "./shared";

/**
 * Life Admin: your own to-do list, where any item can hold a list of its own ("Woolies" → milk,
 * bread). users/{uid}/lifeAdmin/{id}, one document per item, tied together by parentId, for
 * people with the Life Admin module (canUseLife in access/{uid}, see firestore.rules).
 * An item's picture is in users/{uid}/lifePictures/{pictureId}; an item that repeats shares it with its
 * next turns. An item shared with other people is kept elsewhere, with its list (see shared.ts).
 * Writes aren't awaited for the server, so it also works without signal.
 */

/** How deep lists go: an item, its list, and one more. */
export const MAX_DEPTH = 3;

const listOf = (item: LifeItem) => item.shared?.id ?? null;
const now = () => new Date().toISOString();
const logFailure = (what: string) => (err: unknown) => console.warn(`Firestore: couldn't ${what}:`, err);

const NO_PLACE = 1e9;
type Rank = (item: LifeItem) => number;
/** In a list, everyone who sees it has the same order. */
const inList: Rank = (item) => item.order ?? NO_PLACE;

/**
 * The order you dragged the items at the top in: ids. Your own, also for a group's items: you see them among
 * your other ones. Below lifeAdmin, for the same access rule, but not in it: it's no item.
 */
const orderDoc = () => doc(itemsOf(null), "_", "settings", "order");
function atTop(ids: string[], items: LifeItem[]): Rank {
  const places = new Map(ids.map((id, at) => [id, at]));
  // The next turn of one that repeats takes its place.
  const before = new Map(items.flatMap((i) => (i.nextId ? [[i.nextId, i.id] as const] : [])));
  return (item) => {
    for (let id: string | undefined = item.id; id; id = before.get(id)) {
      const place = places.get(id);
      if (place !== undefined) return place;
    }
    return NO_PLACE;
  };
}

/** To do first, as dragged, then soonest first; then what's done, latest first. */
const sortItems = (items: LifeItem[], rank: Rank) =>
  items.sort((a, b) => (a.doneAt && b.doneAt ? b.doneAt.localeCompare(a.doneAt) : Number(!!a.doneAt) - Number(!!b.doneAt) || rank(a) - rank(b) || byDue(a, b)));

function toTree(rows: (StoredLifeItem & { id: string; shared: SharedList | null })[], order: string[]): { items: LifeItem[]; gone: LifeItem[] } {
  const all = new Map(rows.map((r) => [r.id, { ...r, items: [] as LifeItem[], gone: [] as LifeItem[] }]));
  const top: LifeItem[] = [];
  const gone: LifeItem[] = [];
  for (const item of all.values()) {
    // An item whose parent is missing shows at the top rather than vanishing.
    const parent = all.get(item.parentId ?? "");
    // Items in lists could repeat by themselves until 21 December 2026.
    if (parent) item.repeat = null;
    if (item.deleted) (parent?.gone ?? gone).push(item);
    else (parent?.items ?? top).push(item);
  }
  all.forEach((item) => sortItems(item.items, inList));
  return { items: sortItems(top, atTop(order, top)), gone };
}

const named = (shared: SharedRows[]) => shared.flatMap(({ list }) => (list.name ? [list] : [])).sort((a, b) => a.name!.localeCompare(b.name!));

/** Every item, yours and the groups' (as a tree, those at the top first), those with the deleted ones (`all`), the groups you're in, those that are archived, and whether you dragged the items at the top in your own order. */
export function useLifeItems() {
  return useLive<{ items: LifeItem[]; all: LifeItem[]; groups: SharedList[]; archived: SharedList[]; ordered: boolean }>(
    (next, fail) => {
      let own: (StoredLifeItem & { id: string })[] | null = null;
      let shared: SharedRows[] = [];
      let order: string[] | null = null;
      const publish = () => {
        if (!own || !order) return;
        // While an item is being shared, it can be in both places for a moment.
        const inUse = shared.filter(({ list }) => !list.archived);
        const sharedRows = inUse.flatMap(({ list, rows }) => rows.map((r) => ({ ...r, shared: list })));
        const ids = new Set(sharedRows.map((r) => r.id));
        const { items, gone } = toTree([...own.filter((r) => !ids.has(r.id)).map((r) => ({ ...r, shared: null })), ...sharedRows], order);
        next({
          items,
          all: [...items, ...gone],
          ordered: order.length > 0,
          groups: named(inUse),
          archived: named(shared.filter(({ list }) => list.archived)),
        });
      };
      const stopOwn = onSnapshot(
        itemsOf(null),
        (snap) => {
          own = snap.docs.map((d) => ({ ...(d.data() as StoredLifeItem), id: d.id }));
          publish();
        },
        fail,
      );
      const stopOrder = onSnapshot(
        orderDoc(),
        (snap) => {
          order = (snap.data()?.ids as string[] | undefined) ?? [];
          publish();
        },
        (err) => {
          console.warn("Firestore: couldn't read the order of the items:", err);
          order = [];
          publish();
        },
      );
      const stopShared = watchSharedLists((lists) => {
        shared = lists;
        publish();
      });
      return () => {
        stopOwn();
        stopOrder();
        stopShared();
      };
    },
    [],
  );
}

/** parent: the item whose list it goes in, or null for the top: of a group's, or of your own (null). */
export async function addLifeItem(text: string, plan: Plan, parent: LifeItem | null, picture: Blob | null, group: ListId) {
  const list = parent ? listOf(parent) : group;
  const batch = writeBatch(getDb());
  const pictureId = picture ? doc(picturesOf(list)).id : null;
  if (picture && pictureId) await putPicture(batch, pictureDoc(list, pictureId), picture);
  const item: StoredLifeItem = { text: text.trim().slice(0, 500) || "Picture", parentId: parent?.id ?? null, ...plan, pictureId, createdAt: now(), added: addedNow(list), doneAt: null };
  const ref = doc(itemsOf(list));
  batch.set(ref, item);
  const saved = tellItem(list, ref.id, "added");
  batch
    .commit()
    .then(saved)
    .catch(logFailure("add the item"));
}

/** What to save along with a change to an item, for the others' notifications. */
function changedNow(item: LifeItem, what: Changed["what"], from?: string): { changed: Changed | null } {
  const by = addedNow(listOf(item));
  return { changed: by && { ...by, what, ...(from === undefined ? {} : { from }) } };
}

/** For a push to the others: call what it returns once it's saved. */
const changedBy = (item: LifeItem) => tellItem(listOf(item), item.id, "changed");
const update = (item: LifeItem, patch: Partial<StoredLifeItem>, what: string) =>
  void updateDoc(itemDoc(listOf(item), item.id), patch).then(changedBy(item)).catch(logFailure(what));

export function updateLifeItem(item: LifeItem, changes: { text?: string; plan?: Plan }) {
  const patch: Partial<StoredLifeItem> = changedNow(item, changes.text === undefined ? "date" : "text", changes.text === undefined ? undefined : item.text);
  if (changes.text !== undefined) patch.text = changes.text.trim().slice(0, 500);
  if (changes.plan) Object.assign(patch, changes.plan);
  update(item, patch, "update the item");
}

/** Keep an item at the top for good, or stop that. It loses its date, time and repeat: with nothing to tick off, it would stay late. */
export function setPermanent(item: LifeItem, permanent: boolean) {
  const patch: Partial<StoredLifeItem> = permanent ? { permanent, due: null, timeFrom: null, timeTo: null, repeat: null } : { permanent };
  Object.assign(patch, changedNow(item, permanent ? "permanent" : "temporary"));
  update(item, patch, "update the item");
}

/** The items from the top down to this one; empty if it's gone. */
export function pathTo(id: string, items: LifeItem[]): LifeItem[] {
  for (const item of items) {
    if (item.id === id) return [item];
    const rest = pathTo(id, item.items);
    if (rest.length > 0) return [item, ...rest];
  }
  return [];
}

/** How many levels an item and its list take up. */
const levels = (item: LifeItem): number => 1 + Math.max(0, ...item.items.map(levels));

/** The other items whose list this one can go in: any at the top, and those further down that already have a list. */
export function listsFor(item: LifeItem, all: LifeItem[]): LifeItem[] {
  const room = MAX_DEPTH - levels(item);
  const find = (items: LifeItem[], depth: number): LifeItem[] =>
    items.flatMap((i) => {
      if (i.doneAt || i.id === item.id || depth > room) return [];
      const fits = i.id !== item.parentId && (depth === 1 || i.items.length > 0);
      return [...(fits ? [i] : []), ...find(i.items, depth + 1)];
    });
  return find(all, 1);
}

/** Where in a list: before the item with this id, at the end (null), or wherever it goes by itself (undefined). */
export type Place = { list: string; before: string | null | undefined };

/** What's still to do in a list once the item is in that place. */
function placed(item: LifeItem, into: LifeItem, before: string | null): LifeItem[] {
  const others = into.items.filter((i) => !i.doneAt && i.id !== item.id);
  const at = others.findIndex((i) => i.id === before);
  return at < 0 ? [...others, item] : [...others.slice(0, at), item, ...others.slice(at)];
}

/**
 * Put an item at the top before another one, or after all of these (null). `shown`: the ones you see
 * now; with a filter, the others keep their places. `items`: every item at the top.
 */
export function placeAtTop(item: LifeItem, before: string | null, shown: LifeItem[], items: LifeItem[]) {
  const ids = items.flatMap((i) => (i.doneAt || i.id === item.id ? [] : [i.id]));
  const last = shown.filter((i) => i.id !== item.id).at(-1);
  const at = before ? ids.indexOf(before) : last ? ids.indexOf(last.id) + 1 : ids.length;
  setDoc(orderDoc(), { ids: [...ids.slice(0, at), item.id, ...ids.slice(at)] }).catch(logFailure("save the order"));
}
export const sortByDate = () => void deleteDoc(orderDoc()).catch(logFailure("sort the items"));

/** Whether it's there already. */
export const isPlaced = (item: LifeItem, into: LifeItem, before: string | null) =>
  item.parentId === into.id && placed(item, into, before).every((i, at) => i === into.items[at]);

/**
 * Move an item, with its own list, to a place in its list or in another item's. Between your own
 * lists and a group's, it needs a connection. A new place in the same list is no news for the others in a group.
 */
export async function moveToList(item: LifeItem, into: LifeItem, before: Place["before"], all: LifeItem[]) {
  const list = listOf(into);
  const across = listOf(item) !== list;
  const from = flatten(all).find((i) => i.id === item.parentId);
  if (across) await moveItem(item, list, all, into.id);
  const move = across || item.parentId === into.id ? {} : { parentId: into.id, ...changedNow(item, "moved", from?.text) };
  if (before === undefined) {
    if (!across) update(item, { order: null, ...move }, "move the item");
    return;
  }
  const batch = writeBatch(getDb());
  placed(item, into, before).forEach((i, order) => {
    if (i.id === item.id) batch.update(itemDoc(list, i.id), { order, ...move });
    else if (i.order !== order) batch.update(itemDoc(list, i.id), { order });
  });
  const saved = "parentId" in move ? changedBy(item) : undefined;
  batch
    .commit()
    .then(saved)
    .catch(logFailure("move the item"));
}

/** Give an item a (new) picture, or take it away (null). `all`: with the deleted ones, which can have the same picture. */
export async function setLifePicture(item: LifeItem, picture: Blob | null, all: LifeItem[]) {
  const batch = writeBatch(getDb());
  const pictureId = picture ? doc(picturesOf(listOf(item))).id : null;
  if (picture && pictureId) await putPicture(batch, pictureDoc(listOf(item), pictureId), picture);
  const old = item.pictureId;
  if (old && !flattenAll(all).some((i) => i.id !== item.id && i.pictureId === old)) batch.delete(pictureDoc(listOf(item), old));
  batch.update(itemDoc(listOf(item), item.id), { pictureId, ...changedNow(item, "picture") });
  batch.commit().then(changedBy(item)).catch(logFailure("save the picture"));
}

/**
 * Tick an item off, or untick it. Ticking off one that repeats adds its next turn, with a fresh copy
 * of its list; unticking takes that away again. `all` is everything, as useLifeItems gives it.
 */
export function setLifeDone(item: LifeItem, done: boolean, all: LifeItem[]) {
  const batch = writeBatch(getDb());
  const patch: Partial<StoredLifeItem> = { doneAt: done ? now() : null, ...changedNow(item, done ? "done" : "undone") };
  if (done && item.repeat) {
    const due = nextDue(item.due, item.repeat);
    const copy = (from: LifeItem, parentId: string | null) => {
      const id = nextId(from.id, from === item ? due : `list-${due}`);
      const stored: StoredLifeItem = { text: from.text, parentId, due: from === item ? due : null, timeFrom: (from === item && from.timeFrom) || null, timeTo: (from === item && from.timeTo) || null, repeat: from.repeat ?? null, order: from.order ?? null, pictureId: from.pictureId ?? null, createdAt: from.createdAt, doneAt: null };
      batch.set(itemDoc(listOf(item), id), stored);
      // Something in the list that used to repeat by itself is in there once per turn: copy only the latest.
      from.items.filter((i) => !i.nextId).forEach((i) => copy(i, id));
      return id;
    };
    patch.nextId = copy(item, item.parentId);
  } else if (!done && item.nextId) {
    patch.nextId = null;
    // Unless the next one has been done too, or has been shared since.
    const next = flatten(all).find((i) => i.id === item.nextId && !i.doneAt && listOf(i) === listOf(item));
    if (next) batch.update(itemDoc(listOf(next), next.id), { deleted: deletedNow(listOf(next)) });
  }
  batch.update(itemDoc(listOf(item), item.id), patch);
  batch.commit().then(changedBy(item)).catch(logFailure("update the item"));
}

/** Deletes the item with everything in its list; nothing goes for good. */
export function deleteLifeItem(item: LifeItem) {
  updateDoc(itemDoc(listOf(item), item.id), { deleted: deletedNow(listOf(item)) }).catch(logFailure("delete the item"));
}

/** What's above an item, the nearest first. `all`: with the deleted ones. */
export function listsAbove(item: LifeItem, all: LifeItem[]): LifeItem[] {
  const parent = item.parentId ? flattenAll(all).find((i) => i.id === item.parentId) : undefined;
  return parent ? [parent, ...listsAbove(parent, all)] : [];
}

/** Puts a deleted item back where it was, with the lists it was in if those are deleted too. */
export function restoreLifeItem(item: LifeItem, all: LifeItem[]) {
  const batch = writeBatch(getDb());
  for (const i of [item, ...listsAbove(item, all)]) if (i.deleted) batch.update(itemDoc(listOf(i), i.id), { deleted: null });
  batch.commit().catch(logFailure("restore the item"));
}
