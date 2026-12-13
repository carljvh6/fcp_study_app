"use client";

import { useAuth } from "./AuthGate";

/** The signed-in user's photo and name, with a Sign out button, for the header. */
export function UserMenu() {
  const { user, signOut } = useAuth();
  if (!user) return null;
  const name = user.displayName ?? user.email ?? "Signed in";
  return (
    <div className="flex items-center gap-2 text-sm">
      {user.photoURL && (
        // A small Google avatar: next/image would need the host allow-listed for no real gain.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={user.photoURL} alt="" width={24} height={24} referrerPolicy="no-referrer" className="h-6 w-6 rounded-full" />
      )}
      <span className="hidden max-w-40 truncate text-zinc-600 sm:inline dark:text-zinc-300">{name}</span>
      <button
        type="button"
        onClick={() => void signOut()}
        className="rounded px-2 py-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
      >
        Sign out
      </button>
    </div>
  );
}
