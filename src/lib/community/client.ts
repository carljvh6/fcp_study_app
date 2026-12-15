"use client";

import { collection, deleteDoc, doc, onSnapshot, orderBy, query, setDoc } from "firebase/firestore";
import { getAuth } from "@/lib/firebase/client";
import { getDb, withoutUndefined } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import type { StoredUpload, UploadedResource } from "@/lib/uploads/types";

/**
 * The community library: resources people chose to share, readable by everyone the owner has
 * approved (see firestore.rules). community/{uploadId} holds a copy of the resource's details and
 * who shared it; a file stays where it is (uploads/{uid}/{uploadId}/…) and storage.rules let
 * approved users read it while its community/{uploadId} exists. Resources with PII can't be shared.
 */

/** community/{id}: the shared fields of users/{ownerUid}/uploads/{id}, plus who shared it. */
export type StoredCommunityItem = Pick<
  StoredUpload,
  "kind" | "title" | "notes" | "linkCategory" | "topicIds" | "topics" | "library" | "url" | "fileName" | "contentType" | "size" | "storagePath" | "bucket" | "source" | "createdAt"
> & {
  containsPii: false;
  ownerUid: string;
  ownerName: string | null;
  sharedAt: string;
};

/** A shared resource, shaped like your own so the same cards can show it. */
export type CommunityItem = UploadedResource & { ownerUid: string; ownerName: string | null; sharedAt: string };

const communityDoc = (id: string) => doc(getDb(), "community", id);
const logFailure = (what: string) => (err: unknown) => console.warn(`Firestore: couldn't ${what}:`, err);

/** Share (or update the shared copy of) one of your resources. */
export function publishToCommunity(id: string, r: StoredUpload) {
  const user = getAuth().currentUser;
  if (!user || r.containsPii || !(r.kind === "file" || r.kind === "link")) return;
  const item: StoredCommunityItem = withoutUndefined({
    kind: r.kind,
    title: r.title,
    notes: r.notes ?? null,
    topicIds: r.topicIds,
    topics: r.topics,
    library: r.library ?? null,
    linkCategory: r.linkCategory ?? null,
    url: r.url ?? null,
    fileName: r.fileName,
    contentType: r.contentType,
    size: r.size,
    storagePath: r.storagePath,
    bucket: r.bucket,
    source: r.source,
    createdAt: r.createdAt,
    containsPii: false as const,
    ownerUid: user.uid,
    ownerName: user.displayName ?? null,
    sharedAt: new Date().toISOString(),
  });
  setDoc(communityDoc(id), item).catch(logFailure("share it with the community"));
}

/** Stop sharing (you, or the app's owner tidying up). */
export function removeFromCommunity(id: string) {
  deleteDoc(communityDoc(id)).catch(logFailure("stop sharing it"));
}

/** Everything shared with the community, newest first, kept up to date. */
export function useCommunity() {
  return useLive<CommunityItem[]>(
    (next, fail) =>
      onSnapshot(
        query(collection(getDb(), "community"), orderBy("sharedAt", "desc")),
        (snap) =>
          next(
            snap.docs.map((d) => {
              const data = d.data() as StoredCommunityItem;
              return { ...data, id: d.id, kind: data.kind ?? "file", status: "sorted", topics: data.topics ?? [], topicIds: data.topicIds ?? [] };
            }),
          ),
        fail,
      ),
    [],
  );
}
