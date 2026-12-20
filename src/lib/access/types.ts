/**
 * Who may use the app. The owner (NEXT_PUBLIC_OWNER_UID, also hardcoded in firestore.rules and
 * storage.rules) always can. Anyone else signs in with Google and requests access, which writes
 * access/{uid}; the owner approves or denies it on the Access tab.
 */

/** pending: waiting for the owner. approved: in. denied: refused. revoked: was approved, then removed. */
export type AccessStatus = "pending" | "approved" | "denied" | "revoked";

/** access/{uid} in Firestore. */
export type AccessRequest = {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  message: string | null;
  status: AccessStatus;
  /** ISO time (from the server timestamp). */
  requestedAt: string | null;
  decidedAt: string | null;
  /** May read the textbook PDFs and the search index in Storage (owner's choice per person; default off). */
  canReadBooks: boolean;
};

/**
 * What the signed-in user may do. "none": signed in but hasn't asked yet. "visitor": looking around
 * without a Google account (Firebase anonymous sign-in): every tab except the textbooks and the
 * image library, with their own saved data on this device only.
 */
export type Access =
  | { kind: "loading" }
  | { kind: "owner"; canReadBooks: true }
  | { kind: "visitor"; canReadBooks: false }
  | { kind: "none" }
  | { kind: "pending" | "denied" | "revoked"; request: AccessRequest }
  | { kind: "approved"; canReadBooks: boolean; request: AccessRequest };

export const ownerUid = () => process.env.NEXT_PUBLIC_OWNER_UID || null;

/** Longest message a requester can send (also in firestore.rules). */
export const MAX_ACCESS_MESSAGE = 1000;
