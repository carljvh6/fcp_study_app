"use client";

import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { getAuth } from "@/lib/firebase/client";
import { currentUid, getDb } from "@/lib/firebase/firestore";
import { addedNow } from "@/lib/ward/firms";
import { loadPicture, putPicture } from "@/lib/picture";
import { tellItem, tellPerson } from "@/lib/push/tell";
import { flatten, itemDoc, itemsOf, pictureDoc, picturePath, storedItem, type ListId, type LifeItem, type StoredLifeItem } from "./items";

/**
 * Life Admin groups: people who share every item in the group.
 *   lifeLists/{listId}: name, owner, ownerName, emails (everyone who's in it, the owner too), createdAt
 *   lifeLists/{listId}/items, pictures: as in users/{uid}/lifeAdmin and lifePictures
 * Everyone in it sees and changes all of it. Its owner adds and removes people; the others can only
 * leave (firestore.rules). People are added by the email address of the Google account they use here.
 * One without a name holds a single item, shared by itself: how sharing worked at first.
 */
export type SharedList = { id: string; name?: string; owner: string; ownerName: string; emails: string[]; createdAt: string };

export const MAX_GROUP_NAME = 60;
export const MAX_PEOPLE = 20;

const listsCollection = () => collection(getDb(), "lifeLists");
const listDoc = (id: string) => doc(getDb(), "lifeLists", id);

/** As the rules compare it. */
export const myEmail = () => getAuth().currentUser?.email?.toLowerCase() ?? null;
export const isMine = (list: SharedList) => list.owner === currentUid();

export type SharedRows = { list: SharedList; rows: (StoredLifeItem & { id: string })[] };

/** The shared lists you're in, with their items. Calls `next` again whenever something changes. */
export function watchSharedLists(next: (lists: SharedRows[]) => void): Unsubscribe {
  const email = myEmail();
  if (!email) return () => {};
  let lists: SharedList[] = [];
  const rows = new Map<string, SharedRows["rows"]>();
  const listeners = new Map<string, Unsubscribe>();
  const publish = () => next(lists.flatMap((list) => (rows.has(list.id) ? [{ list, rows: rows.get(list.id)! }] : [])));
  const drop = (id: string) => {
    listeners.get(id)?.();
    listeners.delete(id);
    rows.delete(id);
  };
  const stopLists = onSnapshot(
    query(listsCollection(), where("emails", "array-contains", email)),
    { includeMetadataChanges: true },
    (snap) => {
      // Until the server has accepted a new list, its items can't be read yet.
      const known = snap.docs.filter((d) => !d.metadata.hasPendingWrites || listeners.has(d.id));
      lists = known.map((d) => ({ ...(d.data() as Omit<SharedList, "id">), id: d.id }));
      for (const id of [...listeners.keys()]) if (!lists.some((l) => l.id === id)) drop(id);
      for (const { id } of lists) {
        if (listeners.has(id)) continue;
        const stop = onSnapshot(
          itemsOf(id),
          (items) => {
            rows.set(id, items.docs.map((d) => ({ ...(d.data() as StoredLifeItem), id: d.id })));
            publish();
          },
          (err) => {
            // Taken out of the list just now.
            console.warn("Firestore: couldn't read a shared list:", err);
            drop(id);
            publish();
          },
        );
        listeners.set(id, stop);
      }
      publish();
    },
    // Your own list still works, e.g. while the rules for shared ones haven't been deployed.
    (err) => console.warn("Firestore: couldn't read the shared lists:", err),
  );
  return () => {
    stopLists();
    listeners.forEach((stop) => stop());
  };
}

// These wait for the server: other people depend on them, so they need a connection.

/** Start a group with only yourself in it. Returns its id. */
export async function createGroup(name: string): Promise<string> {
  const user = getAuth().currentUser;
  const mine = myEmail();
  if (!user || !mine) throw new Error("You need to be signed in with a Google account to make a group.");
  const list = doc(listsCollection());
  await setDoc(list, {
    name: name.trim().slice(0, MAX_GROUP_NAME),
    owner: user.uid,
    ownerName: (user.displayName || mine).slice(0, 200),
    emails: [mine],
    createdAt: new Date().toISOString(),
  } satisfies Omit<SharedList, "id">);
  return list.id;
}

/** Move an item, with its list, to a group or to your own (null): to the top, or into the list of `parentId`. `all`: every item, as useLifeItems gives them. */
export async function moveItem(item: LifeItem, to: ListId, all: LifeItem[], parentId: string | null = null) {
  const from = item.shared?.id ?? null;
  const moved = flatten([item]);
  const pictures = new Set(moved.flatMap((i) => (i.pictureId ? [i.pictureId] : [])));
  // The pictures first, one write each: together they could be more than one write can hold.
  for (const id of pictures) {
    const batch = writeBatch(getDb());
    await putPicture(batch, pictureDoc(to, id), await loadPicture(picturePath(from, id)));
    await batch.commit();
  }
  const movedIds = new Set(moved.map((i) => i.id));
  const stay = flatten(all).filter((i) => (i.shared?.id ?? null) === from && !movedIds.has(i.id));
  // An earlier turn that's done can have the same picture, and stays where it is.
  const stillUsed = new Set(stay.map((i) => i.pictureId));
  const batch = writeBatch(getDb());
  for (const i of moved) {
    batch.set(itemDoc(to, i.id), i === item ? { ...storedItem(i), parentId, order: null, added: addedNow(to) } : storedItem(i));
    batch.delete(itemDoc(from, i.id));
  }
  for (const id of pictures) if (!stillUsed.has(id)) batch.delete(pictureDoc(from, id));
  const saved = tellItem(to, item.id, "added");
  await batch.commit();
  saved();
  // On its own, after the move: in the same write, the others' open pages miss the item in its new group.
  if (item.shared && !item.shared.name && isMine(item.shared) && stay.length === 0) await deleteDoc(listDoc(item.shared.id));
}

/** Delete a group of yours with everything in it. `items`: the ones at the top of the group. */
export async function deleteGroup(list: SharedList, items: LifeItem[]) {
  const all = flatten(items);
  const refs = [
    ...all.map((i) => itemDoc(list.id, i.id)),
    ...[...new Set(all.flatMap((i) => (i.pictureId ? [i.pictureId] : [])))].map((id) => pictureDoc(list.id, id)),
  ];
  // One write holds at most 500 changes. The group itself goes last: without it, its items are out of reach.
  for (let i = 0; i < refs.length; i += 400) {
    const batch = writeBatch(getDb());
    refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
  await deleteDoc(listDoc(list.id));
}

export async function addPerson(list: SharedList, email: string) {
  await updateDoc(listDoc(list.id), { emails: arrayUnion(email) });
  tellPerson({ list: list.id, person: email })();
}

/** Take someone out of a list, or leave it (your own email). */
export const removePerson = (list: SharedList, email: string) => updateDoc(listDoc(list.id), { emails: arrayRemove(email) });

export const sharedListDoc = listDoc;
