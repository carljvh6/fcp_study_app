"use client";

import { getAuth } from "./client";

/** fetch() to the app's own API routes, with your Firebase ID token (checked by requireAccess). */
export async function authFetch(input: string, init: RequestInit = {}) {
  const user = getAuth().currentUser;
  if (!user) throw new Error("You're not signed in.");
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${await user.getIdToken()}`);
  return fetch(input, { ...init, headers });
}
