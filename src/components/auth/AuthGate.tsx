"use client";

import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getAuth } from "@/lib/firebase/client";

type AuthState = {
  /** The signed-in user, or null when signed out (or still loading). */
  user: User | null;
  /** True until Firebase has said whether someone is signed in. */
  loading: boolean;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

/** The current Firebase user. Only works inside <AuthGate>. */
export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthGate>");
  return value;
}

/**
 * Shows the app only to a signed-in user. Signed out, it shows a "Sign in with Google" screen.
 * If NEXT_PUBLIC_OWNER_UID is set, only that user gets in; anyone else sees "no access".
 *
 * This only hides the UI. Real protection is in the Firebase security rules, and the Next.js
 * server routes still need their own checks.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(
    () =>
      onAuthStateChanged(getAuth(), (next) => {
        setUser(next);
        setLoading(false);
      }),
    [],
  );

  const doSignOut = useCallback(() => signOut(getAuth()), []);
  const value = useMemo(() => ({ user, loading, signOut: doSignOut }), [user, loading, doSignOut]);

  const ownerUid = process.env.NEXT_PUBLIC_OWNER_UID;

  let content: ReactNode;
  if (loading) {
    content = (
      <CenteredScreen>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Loading…</p>
      </CenteredScreen>
    );
  } else if (!user) {
    content = <SignInScreen />;
  } else if (ownerUid && user.uid !== ownerUid) {
    content = (
      <CenteredScreen>
        <h1 className="text-lg font-semibold">This account doesn&apos;t have access</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Signed in as {user.email ?? user.displayName ?? user.uid}.
        </p>
        <button type="button" onClick={doSignOut} className={buttonClass}>
          Sign out
        </button>
      </CenteredScreen>
    );
  } else {
    content = children;
  }

  return <AuthContext.Provider value={value}>{content}</AuthContext.Provider>;
}

const buttonClass =
  "rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-medium shadow-sm hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800";

function CenteredScreen({ children }: { children: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">{children}</main>
  );
}

function SignInScreen() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setBusy(true);
    setError(null);
    try {
      await signInWithPopup(getAuth(), new GoogleAuthProvider());
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        setError(err instanceof Error ? err.message : "Sign-in failed.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <CenteredScreen>
      <h1 className="text-2xl font-semibold tracking-tight">FCP Study Buddy</h1>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">Sign in to continue.</p>
      <button type="button" onClick={signIn} disabled={busy} className={buttonClass}>
        {busy ? "Signing in…" : "Sign in with Google"}
      </button>
      {error && <p className="max-w-sm text-sm text-red-600 dark:text-red-400">{error}</p>}
    </CenteredScreen>
  );
}
