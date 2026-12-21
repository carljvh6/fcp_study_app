"use client";

import {
  arrayRemove,
  arrayUnion,
  collection,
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
import { loadPicture, putPicture } from "@/lib/picture";
import { flatten, itemDoc, itemsOf, pictureDoc, picturePath, storedItem, type LifeItem, type StoredLifeItem } from "./items";

/**
 * Shared Life Admin lists. An item at the top that you share moves, with its list, from your own
 * lifeAdmin to a shared list of its own, and its next turns stay in there:
 *   lifeLists/{listId}: owner, ownerName, emails (everyone who's in it, the owner too), createdAt
 *   lifeLists/{listId}/items, pictures: as in users/{uid}/lifeAdmin and lifePictures
 * Everyone in it sees and changes all of it. Its owner adds and removes people; the others can only
 * leave (firestore.rules). People are added by the email address of the Google account they use here.
 */
export type SharedList = { id: string; owner: string; ownerName: string; emails: string[]; createdAt: string };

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

/** Add someone to an item at the top and its list. `all` is the whole list, as useLifeItems gives it. */
export async function addPerson(item: LifeItem, email: string, all: LifeItem[]) {
  if (item.shared) return updateDoc(listDoc(item.shared.id), { emails: arrayUnion(email) });
  const user = getAuth().currentUser;
  const mine = myEmail();
  if (!user || !mine) throw new Error("You need to be signed in with a Google account to share.");

  const moved = flatten([item]);
  const pictures = new Map<string, Blob>();
  for (const { pictureId } of moved) {
    if (pictureId && !pictures.has(pictureId)) pictures.set(pictureId, await loadPicture(picturePath(null, pictureId)));
  }

  const list = doc(listsCollection());
  const listId = list.id;
  await setDoc(list, {
    owner: user.uid,
    ownerName: (user.displayName || mine).slice(0, 200),
    emails: [mine, email],
    createdAt: new Date().toISOString(),
  } satisfies Omit<SharedList, "id">);
  // The pictures first, one write each: together they could be more than one write can hold.
  for (const [id, picture] of pictures) {
    const batch = writeBatch(getDb());
    await putPicture(batch, pictureDoc(listId, id), picture);
    await batch.commit();
  }
  const movedIds = new Set(moved.map((i) => i.id));
  // An earlier turn that's done can have the same picture, and stays yours.
  const stillUsed = new Set(flatten(all).filter((i) => !i.shared && !movedIds.has(i.id)).map((i) => i.pictureId));
  const batch = writeBatch(getDb());
  for (const i of moved) {
    batch.set(itemDoc(listId, i.id), storedItem(i));
    batch.delete(itemDoc(null, i.id));
  }
  for (const id of pictures.keys()) if (!stillUsed.has(id)) batch.delete(pictureDoc(null, id));
  await batch.commit();
}

/** Take someone out of a list, or leave it (your own email). */
export const removePerson = (list: SharedList, email: string) => updateDoc(listDoc(list.id), { emails: arrayRemove(email) });

export const sharedListDoc = listDoc;
