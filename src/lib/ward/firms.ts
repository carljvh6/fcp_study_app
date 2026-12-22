"use client";

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import type { AccessRequest } from "@/lib/access/types";
import { getAuth } from "@/lib/firebase/client";
import { currentUid, getDb } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import { tellPerson } from "@/lib/push/tell";
import { patientPictureDoc, stickerDoc } from "./sticker";
import type { Level } from "./types";

/**
 * Firms: groups of people who share a patient list.
 *   firms/{firmId}: name, createdBy, createdAt. Everyone with Ward Management sees the names.
 *   firms/{firmId}/members/{uid}: who's in it, or has asked to be (status "pending")
 *   firms/{firmId}/patients, stickers: the shared list (client.ts), for accepted members only
 * Whoever creates a firm is its admin; admins accept, remove and promote people (firestore.rules).
 * Only the app's owner can add people who haven't asked: nobody else sees who uses the app.
 */

export type FirmRole = "admin" | "member";
export type FirmMember = {
  uid: string;
  name: string;
  email: string | null;
  role: FirmRole;
  status: "pending" | "active";
  /** What they are on the ward, set by an admin. */
  level?: Level | null;
};
export type Firm = {
  id: string;
  name: string;
  /** Yours: null if you're not in it and haven't asked. */
  membership: (Pick<FirmMember, "role" | "status"> & { /** ISO time you asked to join, or made it. */ since: string }) | null;
  /** Whether you made it. */
  mine: boolean;
};

export const MAX_FIRM_NAME = 80;

const firmsCollection = () => collection(getDb(), "firms");
const firmDoc = (firmId: string) => doc(getDb(), "firms", firmId);
const membersCollection = (firmId: string) => collection(getDb(), "firms", firmId, "members");
const memberDoc = (firmId: string, uid: string) => doc(getDb(), "firms", firmId, "members", uid);

const me = () => {
  const user = getAuth().currentUser;
  return { name: (user?.displayName || user?.email || "No name").slice(0, 200), email: user?.email ?? null };
};

/** Your name, to show who ticked something off. */
export const myName = () => me().name;

/** Who added something to a list others share, and when: for their notifications. */
export type Added = { by: string; uid: string; at: string };
/** For what you're adding now. Null in your own list (null), where nobody else is. */
export const addedNow = (list: string | null): Added | null => (list ? { by: myName(), uid: currentUid(), at: new Date().toISOString() } : null);

/** On something that's deleted: it's only hidden, and can be restored. by: null in your own list. */
export type Deleted = { at: string; by: string | null };
export const deletedNow = (list: string | null): Deleted => ({ at: new Date().toISOString(), by: list ? myName() : null });

/** Every firm by name, with your own membership of each. */
export const useFirms = () => useLive<Firm[]>(watchFirms, []);

export function watchFirms(next: (firms: Firm[]) => void, fail: (error: Error) => void): Unsubscribe {
  const uid = currentUid();
  let names = new Map<string, Pick<Firm, "name" | "mine">>();
  const memberships = new Map<string, Firm["membership"]>();
  const listeners = new Map<string, Unsubscribe>();
  const publish = () => {
    // Wait until your membership of each firm is known.
    if ([...names.keys()].some((id) => !memberships.has(id))) return;
    next(
      [...names]
        .map(([id, firm]) => ({ id, ...firm, membership: memberships.get(id) ?? null }))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    );
  };
  const stopFirms = onSnapshot(
    firmsCollection(),
    { includeMetadataChanges: true },
    (snap) => {
      // Not one you're just making, until it's saved: asked in that moment, the server can say you're not
      // in it, and Firestore can then go on saying so.
      const saved = snap.docs.filter((d) => !d.metadata.hasPendingWrites || listeners.has(d.id));
      names = new Map(saved.map((d) => [d.id, { name: d.data().name as string, mine: d.data().createdBy === uid }]));
      for (const [id, stop] of listeners) {
        if (names.has(id)) continue;
        stop();
        listeners.delete(id);
        memberships.delete(id);
      }
      for (const id of names.keys()) {
        if (listeners.has(id)) continue;
        listeners.set(
          id,
          onSnapshot(
            memberDoc(id, uid),
            { includeMetadataChanges: true },
            (m) => {
              const data = m.data() as (FirmMember & { createdAt: string }) | undefined;
              // Until the server has accepted a new membership, its patients can't be read yet.
              const known = data && !(m.metadata.hasPendingWrites && data.status === "active" && !memberships.get(id));
              memberships.set(id, known ? { role: data.role, status: data.status, since: data.createdAt } : null);
              publish();
            },
            fail,
          ),
        );
      }
      publish();
    },
    fail,
  );
  return () => {
    stopFirms();
    listeners.forEach((stop) => stop());
  };
}

/** A firm's members and the people waiting to join, for its accepted members. Nothing for your own list (null). */
export function useFirmMembers(firmId: string | null) {
  return useLive<FirmMember[]>(
    (next, fail) => {
      if (!firmId) return () => {};
      return onSnapshot(
        membersCollection(firmId),
        (snap) =>
          next(snap.docs.map((d) => ({ ...(d.data() as FirmMember), uid: d.id })).sort((a, b) => a.name.localeCompare(b.name))),
        fail,
      );
    },
    [firmId],
  );
}

/** How many people are waiting to join the firms you're an admin of. */
export function useWaitingCount(adminOf: string[]) {
  return useLive<number>(
    (next, fail) => {
      const counts = new Map<string, number>();
      const stops = adminOf.map((id) =>
        onSnapshot(
          query(membersCollection(id), where("status", "==", "pending")),
          (snap) => {
            counts.set(id, snap.size);
            next([...counts.values()].reduce((a, b) => a + b, 0));
          },
          fail,
        ),
      );
      return () => stops.forEach((stop) => stop());
    },
    [adminOf],
  );
}

// These wait for the server: other people depend on them, so they need a connection.

/** Create a firm with yourself as its admin. Returns its id. */
export async function createFirm(name: string): Promise<string> {
  const firm = doc(firmsCollection());
  const uid = currentUid();
  const now = new Date().toISOString();
  const batch = writeBatch(getDb());
  batch.set(firm, { name: name.trim().slice(0, MAX_FIRM_NAME), createdBy: uid, createdAt: now });
  batch.set(memberDoc(firm.id, uid), { ...me(), role: "admin", status: "active", createdAt: now });
  await batch.commit();
  return firm.id;
}

export const askToJoin = (firmId: string) =>
  setDoc(memberDoc(firmId, currentUid()), { ...me(), role: "member", status: "pending", createdAt: new Date().toISOString() });

/** Leave a firm, or take back your request to join it. */
export const leaveFirm = (firmId: string) => deleteDoc(memberDoc(firmId, currentUid()));

/** The app's owner: put someone who has Ward Management in a firm you're an admin of, without them asking. */
export async function addMember(firmId: string, { uid, displayName, email }: Pick<AccessRequest, "uid" | "displayName" | "email">) {
  await setDoc(memberDoc(firmId, uid), {
    name: (displayName || email || "No name").slice(0, 200),
    email,
    role: "member",
    status: "active",
    createdAt: new Date().toISOString(),
  });
  tellPerson({ firm: firmId, person: uid })();
}
export async function acceptMember(firmId: string, uid: string) {
  await updateDoc(memberDoc(firmId, uid), { status: "active" });
  tellPerson({ firm: firmId, person: uid })();
}
export const setMemberRole = (firmId: string, uid: string, role: FirmRole) => updateDoc(memberDoc(firmId, uid), { role });
export const setMemberLevel = (firmId: string, uid: string, level: Level | null) => updateDoc(memberDoc(firmId, uid), { level });
/** Remove a member, or decline a request. */
export const removeMember = (firmId: string, uid: string) => deleteDoc(memberDoc(firmId, uid));

/** Delete a firm that has no patients left, apart from deleted ones, which go for good (they would be out of anyone's reach). */
export async function deleteFirm(firmId: string) {
  const { docs: patients } = await getDocs(collection(getDb(), "firms", firmId, "patients"));
  if (patients.some((p) => !p.get("deleted"))) throw new Error("It still has patients. Move or delete them first, discharged and demised ones too.");
  const refs = patients.flatMap((p) => [
    p.ref,
    ...(p.get("stickerAt") ? [stickerDoc(firmId, p.id)] : []),
    ...Object.keys((p.get("pictures") as object | undefined) ?? {}).map((id) => patientPictureDoc(firmId, p.id, id)),
  ]);
  // One write holds at most 500 changes.
  for (let i = 0; i < refs.length; i += 400) {
    const batch = writeBatch(getDb());
    refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
  const members = await getDocs(membersCollection(firmId));
  const batch = writeBatch(getDb());
  members.forEach((m) => batch.delete(m.ref));
  batch.delete(firmDoc(firmId));
  await batch.commit();
}
