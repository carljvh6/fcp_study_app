import "server-only";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth, type DecodedIdToken } from "firebase-admin/auth";
import { firebaseConfig } from "./config";

/**
 * Checks on the server that a request comes from the owner or an approved user, signed in with
 * Firebase Auth. The browser sends its ID token as "Authorization: Bearer <token>" (see authFetch in ./auth-fetch).
 *
 * Verifying an ID token needs only the project id (Google's public signing keys are fetched and
 * cached), so this works locally without credentials, and on App Hosting with its default ones.
 */
const adminAuth = () => getAuth(adminApp());

export const adminApp = () => getApps()[0] ?? initializeApp({ projectId: firebaseConfig.projectId });

type Decision = { ok: boolean; at: number };
/** Recent answers per user, so a burst of requests needs one Firestore read (per server instance). */
const recent = new Map<string, Decision>();
const REMEMBER_MS = 60_000;

/**
 * Whether access/{uid} says "approved", with the FCP Study module (these routes all belong to it). Read from Firestore's REST API with the user's own ID
 * token (firestore.rules let each user read their own access document), so the server needs no
 * service-account credentials, locally or on App Hosting. A user can't approve themselves: the
 * rules only let them create the document as "pending".
 */
async function isApproved(uid: string, token: string): Promise<boolean> {
  const cached = recent.get(uid);
  if (cached && Date.now() - cached.at < REMEMBER_MS) return cached.ok;
  const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/access/${encodeURIComponent(uid)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`Firestore answered ${res.status}`);
  const doc = (await res.json()) as { fields?: { status?: { stringValue?: string }; canUseStudy?: { booleanValue?: boolean } } };
  const ok = doc.fields?.status?.stringValue === "approved" && doc.fields.canUseStudy?.booleanValue !== false;
  recent.set(uid, { ok, at: Date.now() });
  return ok;
}

/** Who the request is from, whatever they have access to, or the response to send (401). */
export async function signedIn(request: Request): Promise<DecodedIdToken | Response> {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return Response.json({ error: "Sign in first." }, { status: 401 });
  try {
    return await adminAuth().verifyIdToken(token);
  } catch {
    return Response.json({ error: "Your sign-in has expired or isn't valid. Reload the page." }, { status: 401 });
  }
}

/** null if the request is from the owner (signed in), else the response to send (401, 403 or 503). */
export async function requireOwner(request: Request): Promise<Response | null> {
  const owner = process.env.NEXT_PUBLIC_OWNER_UID;
  if (!owner) return Response.json({ error: "The server has no owner configured (NEXT_PUBLIC_OWNER_UID)." }, { status: 503 });
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return Response.json({ error: "Sign in first." }, { status: 401 });
  try {
    if ((await adminAuth().verifyIdToken(token)).uid === owner) return null;
  } catch {
    return Response.json({ error: "Your sign-in has expired or isn't valid. Reload the page." }, { status: 401 });
  }
  return Response.json({ error: "Only the owner can do this." }, { status: 403 });
}

/**
 * null if the request is from the owner, an approved user or a visitor (anonymous sign-in), else the response to send (401, 403
 * or 503). The owner is NEXT_PUBLIC_OWNER_UID; approved users have access/{uid}.status "approved".
 */
export async function requireAccess(request: Request): Promise<Response | null> {
  const owner = process.env.NEXT_PUBLIC_OWNER_UID;
  // Fail closed: without an owner configured, nobody gets in.
  if (!owner) return Response.json({ error: "The server has no owner configured (NEXT_PUBLIC_OWNER_UID)." }, { status: 503 });
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return Response.json({ error: "Sign in first." }, { status: 401 });
  let uid: string;
  let visitor: boolean;
  try {
    const decoded = await adminAuth().verifyIdToken(token);
    uid = decoded.uid;
    visitor = decoded.firebase.sign_in_provider === "anonymous";
  } catch {
    return Response.json({ error: "Your sign-in has expired or isn't valid. Reload the page." }, { status: 401 });
  }
  if (uid === owner) return null;
  // Visitor mode (anonymous sign-in): the routes behind requireAccess serve the app's own data
  // (topic boxes, medicines, podcast audio), never textbooks, guideline PDFs or other people's files.
  if (visitor) return null;
  try {
    if (await isApproved(uid, token)) return null;
  } catch {
    return Response.json({ error: "Couldn't check your access. Try again." }, { status: 503 });
  }
  return Response.json({ error: "This account doesn't have access." }, { status: 403 });
}
