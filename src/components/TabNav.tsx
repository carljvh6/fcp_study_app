"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useIsOwner, useIsVisitor, useModules } from "@/components/auth/AuthGate";
import { useAccessRequests } from "@/lib/access/client";
import { isOnPath, moduleOfPath, navTabs, settingsPages, type NavSection, type NavTab } from "@/lib/nav";
import { useUploads } from "@/lib/uploads/client";

const tabClass = (active: boolean) =>
  `whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
    active
      ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
      : "border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100"
  }`;

const subTabClass = (active: boolean) =>
  `whitespace-nowrap rounded-full px-3 py-1 text-sm font-medium transition-colors ${
    active
      ? "bg-teal-600 text-white dark:bg-teal-500"
      : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
  }`;

const sectionIsActive = (pathname: string, tab: NavSection) =>
  [tab.href, ...(tab.pages ?? []).map((p) => p.href), ...(tab.alsoActiveOn ?? [])].some((href) => isOnPath(pathname, href));

export function TabNav() {
  const pathname = usePathname();
  return <TabList pathname={pathname} />;
}

/** Rendered while the current path is not yet known, e.g. under a dynamic route. */
export function TabNavFallback() {
  return <TabList pathname={null} />;
}

/** How many resources wait in the Inbox. Only for people with FCP Study: others can't read uploads. */
export function InboxBadge({ label }: { label: string }) {
  return useModules().study ? <InboxCount label={label} /> : null;
}

function InboxCount({ label }: { label: string }) {
  const { data } = useUploads();
  return <CountBadge count={data ? data.filter((u) => u.status === "inbox").length : null} label={label} />;
}

/** How many access requests wait, for the owner (0 for everyone else). */
export function usePendingRequestCount() {
  const isOwner = useIsOwner();
  const { data } = useAccessRequests();
  return isOwner ? (data?.filter((r) => r.status === "pending").length ?? 0) : 0;
}

export function CountBadge({ count, label, tone = "teal" }: { count: number | null; label: string; tone?: "teal" | "amber" }) {
  if (!count) return null;
  return (
    <span
      className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white ${
        tone === "amber" ? "bg-amber-500" : "bg-teal-600"
      }`}
      aria-label={`${count} ${label}`}
    >
      {count}
    </span>
  );
}

function TabList({ pathname }: { pathname: string | null }) {
  const isOwner = useIsOwner();
  const isVisitor = useIsVisitor();
  const { study } = useModules();
  const visible = (p: NavTab) => (study || p.anyModule) && (!p.ownerOnly || isOwner) && !(p.noVisitors && isVisitor);
  const current = pathname ? navTabs.find((t) => sectionIsActive(pathname, t)) : undefined;
  const inSettings = !!pathname && settingsPages.some((p) => isOnPath(pathname, p.href));
  // Ward Management and Life Admin are their own modules, without the study tabs.
  const pageModule = pathname && moduleOfPath(pathname);
  if (pageModule && pageModule !== "study") return null;
  const subPages = inSettings ? settingsPages : current?.pages;
  return (
    <>
      {study && (
        <nav aria-label="Study tools" className="-mb-px flex gap-1 overflow-x-auto">
          {navTabs.map((tab) => {
            const active = tab === current;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                title={tab.description}
                aria-current={active ? "page" : undefined}
                className={tabClass(active)}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
      )}
      {subPages && pathname && (
        <SubNav label={inSettings ? "Settings" : current!.label} pages={subPages.filter(visible)} pathname={pathname} />
      )}
    </>
  );
}

function SubNav({ label, pages, pathname }: { label: string; pages: NavTab[]; pathname: string }) {
  const pending = usePendingRequestCount();
  return (
    <nav aria-label={label} className="flex items-center gap-1 overflow-x-auto border-t border-zinc-100 py-2 dark:border-zinc-800">
      <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-zinc-400">{label}</span>
      {pages.map((page) => {
        const active = isOnPath(pathname, page.href);
        return (
          <Link
            key={page.href}
            href={page.href}
            title={page.description}
            aria-current={active ? "page" : undefined}
            className={subTabClass(active)}
          >
            {page.label}
            {page.href === "/inbox" && <InboxBadge label="to sort" />}
            {page.href === "/access" && <CountBadge count={pending} label="waiting" tone="amber" />}
          </Link>
        );
      })}
    </nav>
  );
}
