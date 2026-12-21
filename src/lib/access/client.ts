"use client";

import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type DocumentData,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import { getDb } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import { MAX_ACCESS_MESSAGE, type AccessRequest, type AccessStatus, type ModuleName } from "./types";

/**
 * Access requests in Firestore: access/{uid}, one per person who asked. The requester creates
 * their own (status "pending", see firestore.rules) and can read it; only the owner can list,
 * approve, deny, revoke or delete them.
 */

const accessDoc = (uid: string) => doc(getDb(), "access", uid);

const iso = (value: unknown) => (value instanceof Timestamp ? value.toDate().toISOString() : typeof value === "string" ? value : null);

export function toAccessRequest(uid: string, data: DocumentData): AccessRequest {
  return {
    uid,
    email: data.email ?? null,
    displayName: data.displayName ?? null,
    photoURL: data.photoURL ?? null,
    message: data.message ?? null,
    status: (["pending", "approved", "denied", "revoked"].includes(data.status) ? data.status : "pending") as AccessStatus,
    requestedAt: iso(data.requestedAt),
    decidedAt: iso(data.decidedAt),
    canReadBooks: data.canReadBooks === true,
    modules: { study: data.canUseStudy !== false, ward: data.canUseWard === true, life: data.canUseLife === true },
  };
}

/** Your own request, live (null if there isn't one). */
export function subscribeOwnRequest(uid: string, next: (r: AccessRequest | null) => void, fail: (e: Error) => void) {
  return onSnapshot(
    accessDoc(uid),
    { includeMetadataChanges: true },
    (snap) => {
      // "No request" from the offline cache may just mean it was never cached: wait for the server.
      if (!snap.exists() && snap.metadata.fromCache && navigator.onLine) return;
      next(snap.exists() ? toAccessRequest(uid, snap.data()) : null);
    },
    fail,
  );
}

/** Ask the owner for access. Name, email and photo come from your Google account. */
export async function requestAccess(user: User, message: string) {
  const trimmed = message.trim().slice(0, MAX_ACCESS_MESSAGE);
  await setDoc(accessDoc(user.uid), {
    email: user.email ?? null,
    displayName: user.displayName ?? null,
    photoURL: user.photoURL ?? null,
    message: trimmed || null,
    status: "pending",
    requestedAt: serverTimestamp(),
  });
}

/** Owner: every request, pending first, then newest first. */
export function useAccessRequests() {
  return useLive<AccessRequest[]>(
    (next, fail) =>
      onSnapshot(
        collection(getDb(), "access"),
        (snap) => {
          const rank = (s: AccessStatus) => (s === "pending" ? 0 : s === "approved" ? 1 : 2);
          next(
            snap.docs
              .map((d) => toAccessRequest(d.id, d.data()))
              .sort((a, b) => rank(a.status) - rank(b.status) || (b.requestedAt ?? "").localeCompare(a.requestedAt ?? "")),
          );
        },
        fail,
      ),
    [],
  );
}

/** Owner: approve, deny or revoke. */
export function decideAccess(uid: string, status: Exclude<AccessStatus, "pending">) {
  return updateDoc(accessDoc(uid), { status, decidedAt: serverTimestamp() });
}

/** Owner: let this person read the textbooks (books/ and index/ in Storage), or not. */
export function setCanReadBooks(uid: string, canReadBooks: boolean) {
  return updateDoc(accessDoc(uid), { canReadBooks });
}

const MODULE_FIELD: Record<ModuleName, string> = { study: "canUseStudy", ward: "canUseWard", life: "canUseLife" };

/** Owner: give this person a module, or take it away. Their data in it stays. */
export function setModule(uid: string, module: ModuleName, allowed: boolean) {
  return updateDoc(accessDoc(uid), { [MODULE_FIELD[module]]: allowed });
}

/** Owner: remove the request altogether (they can then ask again). Their data under users/{uid} stays. */
export function deleteAccessRequest(uid: string) {
  return deleteDoc(accessDoc(uid));
}
