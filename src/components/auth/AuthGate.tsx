"use client";

import { GoogleAuthProvider, onAuthStateChanged, signInAnonymously, signInWithPopup, signOut, type User } from "firebase/auth";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { requestAccess, subscribeOwnRequest } from "@/lib/access/client";
import { MAX_ACCESS_MESSAGE, modulesOf, ownerUid, type Access, type AccessRequest } from "@/lib/access/types";
import { leavePush } from "@/lib/push/client";
import { getAuth } from "@/lib/firebase/client";
import { moduleOfPath, modules } from "@/lib/nav";

type AuthState = {
  /** The signed-in user, or null when signed out (or still loading). */
  user: User | null;
  /** True until Firebase has said whether someone is signed in. */
  loading: boolean;
  /** What the user may do (owner, approved, pending, …). The app's tabs only render for owner and approved. */
  access: Access;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

/** The current Firebase user. Only works inside <AuthGate>. */
export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthGate>");
  return value;
}

/** True for the owner (the Access tab and other owner-only things). */
export const useIsOwner = () => useAuth().access.kind === "owner";

/** Which modules the signed-in user may open (the owner chooses per person on the Access tab). */
export const useModules = () => modulesOf(useAuth().access);

/** True in visitor mode (no Google account): no textbooks, image library or file uploads. */
export const useIsVisitor = () => useAuth().access.kind === "visitor";

/** Whether the signed-in user may read the textbooks (owner, or approved with "Can read textbooks"). */
export function useCanReadBooks() {
  const { access } = useAuth();
  return access.kind === "owner" || (access.kind === "approved" && access.canReadBooks);
}

/**
 * Shows the app only to a signed-in user who may use it. Signed out, it shows "Sign in with
 * Google". The owner (NEXT_PUBLIC_OWNER_UID) always gets in; anyone else gets in once the owner
 * approves their access request (access/{uid} in Firestore, see src/lib/access/), and until then
 * sees a "Request access" screen, then "pending" or "denied".
 *
 * "Look around as a visitor" on the sign-in screen signs in anonymously (Firebase anonymous auth,
 * which must be enabled in the Firebase console): no approval needed, but no textbooks, image
 * library or file uploads, and what they save stays in their own anonymous space.
 *
 * This only hides the UI. Real protection is in the Firebase security rules, and the Next.js
 * server routes check the same thing (src/lib/firebase/admin.ts).
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  // The signed-in user's own access request, tagged with whose it is (null request: none).
  const [own, setOwn] = useState<{ uid: string; request: AccessRequest | null; error: string | null } | null>(null);

  useEffect(
    () =>
      onAuthStateChanged(getAuth(), (next) => {
        setUser(next);
        setLoading(false);
      }),
    [],
  );

  const owner = ownerUid();
  const isOwner = !!user && !!owner && user.uid === owner;
  const isVisitor = !!user?.isAnonymous;
  const uid = user && !isVisitor ? user.uid : null;

  useEffect(() => {
    if (!uid || isOwner) return;
    return subscribeOwnRequest(
      uid,
      (request) => setOwn({ uid, request, error: null }),
      (err) => setOwn({ uid, request: null, error: err.message }),
    );
  }, [uid, isOwner]);

  const access: Access = useMemo(() => {
    if (!user) return { kind: "loading" };
    if (isOwner) return { kind: "owner", canReadBooks: true };
    if (isVisitor) return { kind: "visitor", canReadBooks: false };
    if (!own || own.uid !== user.uid) return { kind: "loading" };
    const r = own.request;
    if (!r) return { kind: "none" };
    if (r.status === "approved") return { kind: "approved", canReadBooks: r.canReadBooks, request: r };
    return { kind: r.status, request: r };
  }, [user, isOwner, isVisitor, own]);

  const doSignOut = useCallback(async () => {
    // Whoever uses this device next shouldn't get your notifications.
    await leavePush();
    await signOut(getAuth());
  }, []);
  const value = useMemo(() => ({ user, loading, access, signOut: doSignOut }), [user, loading, access, doSignOut]);

  let content: ReactNode;
  if (loading || (user && access.kind === "loading")) {
    content = (
      <CenteredScreen>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Loading…</p>
      </CenteredScreen>
    );
  } else if (!user) {
    content = <SignInScreen />;
  } else if (!owner) {
    content = (
      <NoAccessScreen user={user} signOut={doSignOut} title="This app isn't set up yet">
        No owner is configured (NEXT_PUBLIC_OWNER_UID).
      </NoAccessScreen>
    );
  } else if (access.kind === "owner" || access.kind === "approved" || access.kind === "visitor") {
    content = (
      <ModuleGate user={user} access={access} signOut={doSignOut}>
        {children}
      </ModuleGate>
    );
  } else if (access.kind === "pending") {
    content = (
      <NoAccessScreen user={user} signOut={doSignOut} title="Your request is waiting">
        You asked for access{access.request.requestedAt ? ` on ${new Date(access.request.requestedAt).toLocaleDateString()}` : ""}.
        This page opens the app by itself once it&apos;s approved.
      </NoAccessScreen>
    );
  } else if (access.kind === "denied" || access.kind === "revoked") {
    content = (
      <NoAccessScreen
        user={user}
        signOut={doSignOut}
        title={access.kind === "denied" ? "Your request wasn't approved" : "Your access was removed"}
      >
        Ask the app&apos;s owner if you think this is a mistake.
      </NoAccessScreen>
    );
  } else {
    content = <RequestAccessScreen user={user} signOut={doSignOut} loadError={own?.error ?? null} />;
  }

  return <AuthContext.Provider value={value}>{content}</AuthContext.Provider>;
}

/** Shows a page only to people who have its module. */
function ModuleGate({ user, access, signOut, children }: { user: User; access: Access; signOut: () => void; children: ReactNode }) {
  const page = moduleOfPath(usePathname());
  const router = useRouter();
  const allowed = modulesOf(access);
  const first = modules.find((m) => allowed[m.module]);
  // The app opens on FCP Study, so people without it are sent on to the first module they have.
  const sendTo = page === "study" && !allowed.study ? first?.href : undefined;
  useEffect(() => {
    if (sendTo) router.replace(sendTo);
  }, [sendTo, router]);

  if (sendTo) {
    return (
      <CenteredScreen>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Loading…</p>
      </CenteredScreen>
    );
  }
  if (!first) {
    return (
      <NoAccessScreen user={user} signOut={signOut} title="Nothing is switched on for you yet">
        Ask the app&apos;s owner to give you {modules.map((m) => m.label).join(" or ")}.
      </NoAccessScreen>
    );
  }
  if (page && !allowed[page]) {
    return (
      <NoAccessScreen user={user} signOut={signOut} title={`You don't have ${modules.find((m) => m.module === page)?.label}`}>
        {access.kind === "visitor" ? "It isn't available to visitors. Sign in with Google and ask for access." : "Ask the app's owner to switch it on for you."}{" "}
        <Link href={first.href} className="text-teal-700 underline dark:text-teal-400">
          Go to {first.label}
        </Link>
      </NoAccessScreen>
    );
  }
  return children;
}

/** The module the app was opened at, for the name on the sign-in screens. */
function useOpenedModule() {
  const page = moduleOfPath(usePathname()) ?? "study";
  return modules.find((m) => m.module === page) ?? modules[0];
}

function NoAccessScreen({
  user,
  signOut,
  title,
  children,
}: {
  user: User;
  signOut: () => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <CenteredScreen>
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="max-w-md text-sm text-zinc-600 dark:text-zinc-300">{children}</p>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        {user.isAnonymous ? "You're a visitor." : `Signed in as ${user.email ?? user.displayName ?? user.uid}.`}
      </p>
      <button type="button" onClick={signOut} className={buttonClass}>
        Sign out
      </button>
    </CenteredScreen>
  );
}

function RequestAccessScreen({ user, signOut, loadError }: { user: User; signOut: () => void; loadError: string | null }) {
  const { title: appName } = useOpenedModule();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await requestAccess(user, message);
      // The live subscription in AuthGate switches to the "waiting" screen.
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send the request.");
      setBusy(false);
    }
  }

  return (
    <CenteredScreen>
      <h1 className="text-2xl font-semibold tracking-tight">{appName}</h1>
      <p className="max-w-md text-sm text-zinc-600 dark:text-zinc-300">
        This is a private app. Ask for access and the owner will let you in. You&apos;ll get your own private space:
        what you save is only yours.
      </p>
      <form onSubmit={submit} className="flex w-full max-w-md flex-col gap-3 text-left">
        <div className="flex items-center gap-3 rounded-md border border-zinc-200 bg-white p-3 text-sm dark:border-zinc-800 dark:bg-zinc-900">
          {user.photoURL && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.photoURL} alt="" width={32} height={32} referrerPolicy="no-referrer" className="h-8 w-8 rounded-full" />
          )}
          <div className="min-w-0">
            <p className="truncate font-medium">{user.displayName ?? "Your Google account"}</p>
            <p className="truncate text-zinc-500 dark:text-zinc-400">{user.email}</p>
          </div>
        </div>
        <label className="text-sm font-medium">
          Message <span className="font-normal text-zinc-500">(optional)</span>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={MAX_ACCESS_MESSAGE}
            rows={3}
            placeholder="Who you are, e.g. “Thandi, FCP Part II 2027”"
            className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-normal outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-zinc-700 dark:bg-zinc-900"
          />
        </label>
        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-teal-700 disabled:opacity-50"
          >
            {busy ? "Sending…" : "Request access"}
          </button>
          <button type="button" onClick={signOut} className={buttonClass}>
            Sign out
          </button>
        </div>
        {(error || loadError) && <p className="text-sm text-red-600 dark:text-red-400">{error ?? loadError}</p>}
      </form>
    </CenteredScreen>
  );
}

const buttonClass =
  "rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-medium shadow-sm hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800";

function CenteredScreen({ children }: { children: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">{children}</main>
  );
}

function SignInScreen() {
  const { title: appName, module } = useOpenedModule();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn(visitor: boolean) {
    setBusy(true);
    setError(null);
    try {
      if (visitor) await signInAnonymously(getAuth());
      else await signInWithPopup(getAuth(), new GoogleAuthProvider());
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === "auth/operation-not-allowed" || code === "auth/admin-restricted-operation") {
        setError("Visitor mode isn't switched on yet.");
      } else if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        setError(err instanceof Error ? err.message : "Sign-in failed.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <CenteredScreen>
      <h1 className="text-2xl font-semibold tracking-tight">{appName}</h1>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">Sign in to continue.</p>
      <button type="button" onClick={() => void signIn(false)} disabled={busy} className={buttonClass}>
        {busy ? "Signing in…" : "Sign in with Google"}
      </button>
      {module === "study" && (
        <>
          <button
            type="button"
            onClick={() => void signIn(true)}
            disabled={busy}
            className="text-sm text-teal-700 underline-offset-2 hover:underline disabled:opacity-50 dark:text-teal-400"
          >
            Look around as a visitor
          </button>
          <p className="max-w-sm text-xs text-zinc-500 dark:text-zinc-400">
            Visitors can try every tab except the textbooks and the image library, without an account.
          </p>
        </>
      )}
      {error && <p className="max-w-sm text-sm text-red-600 dark:text-red-400">{error}</p>}
    </CenteredScreen>
  );
}
