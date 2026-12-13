/**
 * The Firebase web app config for project fcp-study-app.
 *
 * These values identify the project to Google's servers; they are not secrets and are safe to
 * commit. Access is controlled by Firebase Auth plus the security rules in firestore.rules and
 * storage.rules (and, for the Next.js server routes, by checks still to be added).
 */
export const firebaseConfig = {
  apiKey: "AIzaSyBUVWsdEcm1hgc73-v5pJmDvT3lBMm4EC8",
  authDomain: "fcp-study-app.firebaseapp.com",
  projectId: "fcp-study-app",
  storageBucket: "fcp-study-app.firebasestorage.app",
  messagingSenderId: "377969324872",
  appId: "1:377969324872:web:77a784786172f81e1ab97d",
} as const;
