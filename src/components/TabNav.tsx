"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { navTabs } from "@/lib/nav";
import { useUploads } from "@/lib/uploads/client";

export function TabNav() {
  const pathname = usePathname();
  return (
    <TabList isActive={(href) => pathname === href || pathname.startsWith(`${href}/`)} />
  );
}

/** Rendered while the current path is not yet known, e.g. under a dynamic route. */
export function TabNavFallback() {
  return <TabList isActive={() => false} />;
}

/** How many resources wait in the Inbox (null while loading). */
function useInboxCount() {
  const { data } = useUploads();
  return data ? data.filter((u) => u.status === "inbox").length : null;
}

function TabList({ isActive }: { isActive: (href: string) => boolean }) {
  const inboxCount = useInboxCount();
  return (
    <nav aria-label="Study tools" className="-mb-px flex gap-1 overflow-x-auto">
      {navTabs.map((tab) => {
        const active = isActive(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            title={tab.description}
            aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              active
                ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
                : "border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            {tab.label}
            {tab.href === "/inbox" && !!inboxCount && (
              <span
                className="ml-1.5 rounded-full bg-teal-600 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white"
                aria-label={`${inboxCount} to sort`}
              >
                {inboxCount}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
