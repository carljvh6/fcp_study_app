import {
  collection,
  doc,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";
import { getAuth, getFirebaseApp } from "./client";

let db: Firestore | null = null;

/**
 * Firestore for the browser, with an offline cache in IndexedDB shared by all open tabs: reads
 * come from the cache when offline, and writes made offline are sent once you're back online.
 */
export function getDb(): Firestore {
  if (!db) {
    const app = getFirebaseApp();
    try {
      db = initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      });
    } catch {
      // Already initialised (e.g. after a hot reload): use that instance.
      db = getFirestore(app);
    }
  }
  return db;
}

/** The signed-in user's uid. The app only renders behind AuthGate, so there always is one. */
export function currentUid(): string {
  const user = getAuth().currentUser;
  if (!user) throw new Error("You're not signed in.");
  return user.uid;
}

/**
 * Everything you save lives under users/{uid}/ (see firestore.rules):
 *   reviewEvents/{id}, reviewSchedule/{topicId}, history/{id}, episodes/{episodeKey},
 *   state/priorities, state/player, state/reader, uploads/{uploadId},
 *   chapterProgress/{bookSlug}__{chapterId}, podcastTopics/{episodeKey},
 *   podcastNew/{showSlug},
 *   wardPatients/{id}, wardStickers/{patientId}, wardNames/{key} (only with Ward Management),
 *   lifeAdmin/{id}, lifePictures/{id} (only with Life Admin),
 *   notifications/seen (src/lib/notifications/client.ts)
 * What's shared is outside it: firms (src/lib/ward/firms.ts) and lifeLists (src/lib/life/shared.ts).
 */
export const userCollection = (name: string) => collection(getDb(), "users", currentUid(), name);
export const userDoc = (...path: [string, ...string[]]) => doc(getDb(), "users", currentUid(), ...path);

/** Firestore rejects undefined values: drop them. */
export function withoutUndefined<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}
