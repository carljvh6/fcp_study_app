"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ModuleSwitch } from "@/components/ModuleSwitch";
import { NotificationsButton } from "@/components/notifications/NotificationsButton";
import { CountBadge, InboxBadge, usePendingRequestCount } from "@/components/TabNav";
import { isOnPath, settingsPages } from "@/lib/nav";
import { useAuth, useIsOwner } from "./AuthGate";

/** The signed-in user's photo and name, with Settings and Sign out buttons, for the header. */
export function UserMenu() {
  return <Menu pathname={usePathname()} />;
}

/** Rendered while the current path is not yet known, e.g. under a dynamic route. */
export function UserMenuFallback() {
  return <Menu pathname={null} />;
}

function Menu({ pathname }: { pathname: string | null }) {
  const { user, access, signOut } = useAuth();
  if (!user) return null;
  const visitor = access.kind === "visitor";
  const name = visitor ? "Visitor" : (user.displayName ?? user.email ?? "Signed in");
  return (
    // `contents`: on a phone the module switch wraps to its own row under the title and the menu.
    <div className="contents">
      <div className="order-last w-full sm:order-none sm:ml-auto sm:w-auto">
        <ModuleSwitch pathname={pathname} />
      </div>
      <div className="ml-auto flex items-center gap-2 text-sm sm:ml-0">
        {user.photoURL && (
          // A small Google avatar: next/image would need the host allow-listed for no real gain.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.photoURL} alt="" width={24} height={24} referrerPolicy="no-referrer" className="h-6 w-6 rounded-full" />
        )}
        <span className="hidden max-w-40 truncate text-zinc-600 sm:inline dark:text-zinc-300">{name}</span>
        <NotificationsButton />
        <SettingsButton pathname={pathname} />
        <button
          type="button"
          onClick={() => void signOut()}
          className="rounded px-2 py-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          {visitor ? "Sign in" : "Sign out"}
        </button>
      </div>
    </div>
  );
}

/** Opens Settings (Access for the owner, Appearance, Offline, Inbox), with what's waiting there. */
function SettingsButton({ pathname }: { pathname: string | null }) {
  const isOwner = useIsOwner();
  const pending = usePendingRequestCount();
  const first = settingsPages.find((p) => !p.ownerOnly || isOwner) ?? settingsPages[0];
  const active = !!pathname && settingsPages.some((p) => isOnPath(pathname, p.href));
  return (
    <Link
      href={first.href}
      title="Access, appearance, offline downloads and your Inbox"
      aria-current={active ? "page" : undefined}
      className={`flex items-center rounded px-2 py-1 ${
        active
          ? "bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300"
          : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
      }`}
    >
      <span aria-hidden className="mr-1">⚙</span>Settings
      <CountBadge count={pending} label="access requests waiting" tone="amber" />
      <InboxBadge label="in your Inbox" />
    </Link>
  );
}
