"use client";

import { deleteDoc, doc, onSnapshot, orderBy, query, setDoc, updateDoc } from "firebase/firestore";
import { userCollection, userDoc } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";

/**
 * Feature requests: ideas for this app, jotted down on Add resource and kept in the Inbox.
 *   users/{uid}/featureRequests/{id}: title, details, status (open, done), createdAt, doneAt
 * Writes aren't awaited for the server, so they also work offline.
 */

export type FeatureStatus = "open" | "done";
export type StoredFeatureRequest = {
  title: string;
  details: string | null;
  status: FeatureStatus;
  createdAt: string;
  doneAt: string | null;
  updatedAt?: string;
};
export type FeatureRequest = StoredFeatureRequest & { id: string };

const now = () => new Date().toISOString();
const logFailure = (what: string) => (err: unknown) => console.warn(`Firestore: couldn't ${what}:`, err);

/** All your feature requests, newest first. */
export function useFeatureRequests() {
  return useLive<FeatureRequest[]>(
    (next, fail) =>
      onSnapshot(
        query(userCollection("featureRequests"), orderBy("createdAt", "desc")),
        (snap) => next(snap.docs.map((d) => ({ id: d.id, ...(d.data() as StoredFeatureRequest) }))),
        fail,
      ),
    [],
  );
}

export function addFeatureRequest(title: string, details: string | null): string {
  const ref = doc(userCollection("featureRequests"));
  const data: StoredFeatureRequest = {
    title: title.trim().slice(0, 300),
    details: details?.trim().slice(0, 5000) || null,
    status: "open",
    createdAt: now(),
    doneAt: null,
  };
  setDoc(ref, data).catch(logFailure("save the feature request"));
  return ref.id;
}

export function updateFeatureRequest(id: string, changes: { title?: string; details?: string | null; status?: FeatureStatus }) {
  const patch: Record<string, unknown> = { updatedAt: now() };
  if (changes.title !== undefined) patch.title = changes.title.trim().slice(0, 300) || "Untitled";
  if (changes.details !== undefined) patch.details = changes.details?.trim().slice(0, 5000) || null;
  if (changes.status) {
    patch.status = changes.status;
    patch.doneAt = changes.status === "done" ? now() : null;
  }
  updateDoc(userDoc("featureRequests", id), patch).catch(logFailure("update the feature request"));
}

export function deleteFeatureRequest(id: string) {
  deleteDoc(userDoc("featureRequests", id)).catch(logFailure("delete the feature request"));
}
