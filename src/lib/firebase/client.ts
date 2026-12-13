import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth as getFirebaseAuth, type Auth } from "firebase/auth";
import { firebaseConfig } from "./config";

/** The Firebase app, created on first use (and only once, even across hot reloads). */
export function getFirebaseApp(): FirebaseApp {
  return getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
}

/** Firebase Auth for the browser. Call it from client code only (event handlers, effects). */
export function getAuth(): Auth {
  return getFirebaseAuth(getFirebaseApp());
}
