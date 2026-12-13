import "server-only";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { firebaseConfig } from "./config";

/**
 * Checks on the server that a request comes from the owner, signed in with Firebase Auth. The
 * browser sends its ID token as "Authorization: Bearer <token>" (see authFetch in ./auth-fetch).
 *
 * Verifying an ID token needs only the project id (Google's public signing keys are fetched and
 * cached), so this works locally without credentials, and on App Hosting with its default ones.
 */
function adminAuth() {
  const app = getApps()[0] ?? initializeApp({ projectId: firebaseConfig.projectId });
  return getAuth(app);
}

/** null if the request is from the owner, else the response to send (401 or 403). */
export async function requireOwner(request: Request): Promise<Response | null> {
  const owner = process.env.NEXT_PUBLIC_OWNER_UID;
  // Fail closed: without an owner configured, nobody gets in.
  if (!owner) return Response.json({ error: "The server has no owner configured (NEXT_PUBLIC_OWNER_UID)." }, { status: 503 });
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return Response.json({ error: "Sign in first." }, { status: 401 });
  try {
    const decoded = await adminAuth().verifyIdToken(token);
    if (decoded.uid !== owner) return Response.json({ error: "This account doesn't have access." }, { status: 403 });
    return null;
  } catch {
    return Response.json({ error: "Your sign-in has expired or isn't valid. Reload the page." }, { status: 401 });
  }
}
