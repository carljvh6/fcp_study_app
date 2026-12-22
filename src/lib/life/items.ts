import { collection, doc } from "firebase/firestore";
import type { Repeat, Times } from "@/lib/due";
import { getDb, userCollection } from "@/lib/firebase/firestore";
import type { Added, Deleted } from "@/lib/ward/firms";
import type { SharedList } from "./shared";

/** What a Life Admin item is and where it's kept: your own list (null), or a shared one's id. */
export type ListId = string | null;

/** from: what it was called before, or the item whose list it was in. */
export type Changed = Added & { what: "text" | "date" | "picture" | "done" | "undone" | "permanent" | "temporary" | "moved"; from?: string };

export type StoredLifeItem = Times & {
  text: string;
  /** The item whose list this is in, or null at the top. */
  parentId: string | null;
  /** YYYY-MM-DD */
  due: string | null;
  /** Only for items at the top. How often it comes back: ticking it off adds the next one, with its list. */
  repeat?: Repeat | null;
  /** Its place in the list it's in, once someone has dragged something there. Those without one come after, soonest first. */
  order?: number | null;
  /** At the top only: a list that's always there, e.g. for shopping. It can't be ticked off, only what's in it. */
  permanent?: boolean;
  /** Once ticked off: the id of the next one it added. */
  nextId?: string | null;
  pictureId?: string | null;
  createdAt: string;
  /** In a group: who added it (or moved it there) and when. Not for the next turn of one that repeats, nor what moved along in a list. */
  added?: Added | null;
  /** In a group: the latest change to it, and by whom. */
  changed?: Changed | null;
  doneAt: string | null;
  /** Set once it's deleted, along with its list: what's in there isn't marked itself. */
  deleted?: Deleted | null;
};
/** items: its list, without what's deleted from it (gone). shared: the shared list it's in, or null if it's only yours. */
export type LifeItem = StoredLifeItem & { id: string; items: LifeItem[]; gone: LifeItem[]; shared: SharedList | null };

export const itemsOf = (list: ListId) => (list ? collection(getDb(), "lifeLists", list, "items") : userCollection("lifeAdmin"));
export const itemDoc = (list: ListId, id: string) => doc(itemsOf(list), id);
export const picturesOf = (list: ListId) => (list ? collection(getDb(), "lifeLists", list, "pictures") : userCollection("lifePictures"));
export const pictureDoc = (list: ListId, id: string) => doc(picturesOf(list), id);
export const picturePath = (list: ListId, id: string) => pictureDoc(list, id).path;

/** The item as it's stored: without its id, its list and where it was. */
export function storedItem({ text, parentId, due, timeFrom, timeTo, repeat, order, permanent, nextId, pictureId, createdAt, doneAt, deleted }: LifeItem): StoredLifeItem {
  return { text, parentId, due, timeFrom: timeFrom ?? null, timeTo: timeTo ?? null, repeat: repeat ?? null, order: order ?? null, permanent: permanent ?? false, nextId: nextId ?? null, pictureId: pictureId ?? null, createdAt, doneAt, deleted: deleted ?? null };
}

/** Every item in a tree of lists, apart from deleted ones. */
export const flatten = (items: LifeItem[]): LifeItem[] => items.flatMap((i) => [i, ...flatten(i.items)]);
/** With the deleted ones, to know what's kept and which pictures are in use. */
export const flattenAll = (items: LifeItem[]): LifeItem[] => items.flatMap((i) => [i, ...flattenAll(i.items), ...flattenAll(i.gone)]);
