"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { isOnPath, settingsPages } from "@/lib/nav";
import type { ActionResult } from "@/lib/priorities/types";
import type { GroupKind } from "@/lib/syllabus/types";
import { TopicResourcesDialog, TopicResourcesPanel, type SelectedEntry } from "./TopicResourcesDialog";

/** The Part II syllabus, trimmed to what the sidebar shows. */
export type SidebarTopic = {
  slug: string;
  title: string;
  /** Section heading as written in the syllabus, used to look entries up in the resources DB. */
  sourceTitle: string;
  groups: { kind: GroupKind; label: string; items: string[] }[];
};

const HIDDEN_KEY = "topic-sidebar-hidden";
/** How long the pointer rests on a condition before its box shows, and how long it lingers after. */
const HOVER_OPEN_MS = 250;
const HOVER_CLOSE_MS = 300;

/** anchorTop: the condition's top; left: just right of the bar. Both in window coordinates. */
type Hovered = { entry: SelectedEntry; anchorTop: number; left: number };

/**
 * The Part II topics as a left bar on every tab but the Part II topics tab. Systems start
 * collapsed and open on click; clicking a condition opens its resources box. The bar can be
 * hidden, and remembers that between visits. On the Settings pages it starts hidden every time.
 */
export function TopicSidebar({ topics }: { topics: SidebarTopic[] }) {
  const pathname = usePathname();
  const onSettings = settingsPages.some((p) => isOnPath(pathname, p.href));
  const [hiddenByYou, setHiddenByYou] = useState(false);
  /** The Settings page it was opened on. */
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const hidden = onSettings ? openedOn !== pathname : hiddenByYou;
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<(SelectedEntry & { id: number }) | null>(null);
  const [status, setStatus] = useState<ActionResult | null>(null);
  const nextId = useRef(0);
  const asideRef = useRef<HTMLElement>(null);
  const [hovered, setHovered] = useState<Hovered | null>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Hovering a condition shows its box beside the bar after a short pause. The box stays while
  // the pointer is on the condition or on the box, so you can move over to it and use it.
  const hoverStart = (entry: SelectedEntry, el: HTMLElement) => {
    clearTimeout(closeTimer.current);
    clearTimeout(openTimer.current);
    openTimer.current = setTimeout(
      () =>
        setHovered({
          entry,
          anchorTop: el.getBoundingClientRect().top,
          left: (asideRef.current?.getBoundingClientRect().right ?? 288) + 8,
        }),
      HOVER_OPEN_MS,
    );
  };
  const hoverEnd = () => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setHovered(null), HOVER_CLOSE_MS);
  };
  const keepHover = () => clearTimeout(closeTimer.current);
  const closeHover = () => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
    setHovered(null);
  };
  useEffect(
    () => () => {
      clearTimeout(openTimer.current);
      clearTimeout(closeTimer.current);
    },
    [],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off restore from localStorage
    if (localStorage.getItem(HIDDEN_KEY) === "1") setHiddenByYou(true);
  }, []);

  const toggleHidden = (value: boolean) => {
    if (onSettings) return setOpenedOn(value ? null : pathname);
    setHiddenByYou(value);
    localStorage.setItem(HIDDEN_KEY, value ? "1" : "0");
  };

  // Stick just below the header and end just above the podcast player bar. Both are sticky too,
  // and their heights depend on fonts and window width. If the bar were taller than that space,
  // scrolling to the end of a short page would push its top up under the header.
  useEffect(() => {
    const header = document.querySelector<HTMLElement>("[data-site-header]");
    const aside = asideRef.current;
    if (!header || !aside) return;
    const fit = () => {
      const player = document.querySelector<HTMLElement>("[data-player-bar]");
      const used = header.offsetHeight + (player?.offsetHeight ?? 0);
      aside.style.top = `${header.offsetHeight}px`;
      aside.style.height = `calc(100dvh - ${used}px)`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(header);
    observer.observe(document.body); // the player bar comes and goes
    return () => observer.disconnect();
  }, [hidden]);

  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(null), 4000);
    return () => clearTimeout(timer);
  }, [status]);

  const q = query.trim().toLowerCase();
  const visible = useMemo(() => {
    if (!q) return topics;
    return topics.flatMap((t) => {
      if (t.title.toLowerCase().includes(q)) return [t];
      const groups = t.groups
        .map((g) => ({ ...g, items: g.items.filter((i) => i.toLowerCase().includes(q)) }))
        .filter((g) => g.items.length > 0);
      return groups.length ? [{ ...t, groups }] : [];
    });
  }, [topics, q]);

  const toggle = (slug: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });

  const dialog = selected && (
    <TopicResourcesDialog
      key={selected.id}
      source="sidebar"
      entry={selected}
      onClose={() => setSelected((s) => (s?.id === selected.id ? null : s))}
      onResult={setStatus}
    />
  );

  const toast = status && (
    <div
      role="status"
      className={`fixed bottom-20 left-1/2 z-30 -translate-x-1/2 rounded-md px-4 py-2 text-sm text-white shadow-lg ${
        status.ok ? "bg-zinc-900 dark:bg-zinc-700" : "bg-rose-600"
      }`}
    >
      {status.ok ? status.message : status.error}
    </div>
  );

  if (hidden) {
    return (
      <>
        <button
          type="button"
          onClick={() => toggleHidden(false)}
          title="Show the Part II topics bar"
          className="fixed left-0 top-1/2 z-10 -translate-y-1/2 rounded-r-md border border-l-0 border-zinc-300 bg-white px-1.5 py-3 text-xs font-medium text-zinc-600 shadow-sm [writing-mode:vertical-rl] hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          Topics ›
        </button>
        {dialog}
        {toast}
      </>
    );
  }

  return (
    <>
      <aside
        ref={asideRef}
        aria-label="Part II topics"
        className="sticky top-[86px] flex h-[calc(100dvh-86px)] w-72 shrink-0 self-start flex-col border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="flex items-center gap-2 border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
          <Link href="/topics" className="flex-1 text-xs font-semibold uppercase tracking-wide text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200">
            Part II topics
          </Link>
          {open.size > 0 && (
            <button
              type="button"
              onClick={() => setOpen(new Set())}
              className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
            >
              Collapse
            </button>
          )}
          <button
            type="button"
            onClick={() => toggleHidden(true)}
            aria-label="Hide the topics bar"
            title="Hide the topics bar"
            className="rounded px-1.5 py-0.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            ‹
          </button>
        </div>
        <div className="px-3 py-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter, e.g. malaria"
            aria-label="Filter topics"
            className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-zinc-700 dark:bg-zinc-950"
          />
        </div>
        <nav className="flex-1 overflow-y-auto px-2 pb-4 text-sm">
          {visible.length === 0 && <p className="px-2 py-1 text-xs text-zinc-500">No matches.</p>}
          <ul className="space-y-0.5">
            {visible.map((t) => {
              const expanded = q !== "" || open.has(t.slug);
              return (
                <li key={t.slug}>
                  <button
                    type="button"
                    onClick={() => toggle(t.slug)}
                    aria-expanded={expanded}
                    className="flex w-full items-start gap-1.5 rounded px-1.5 py-1 text-left font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <span aria-hidden className={`mt-0.5 text-[10px] text-zinc-400 transition-transform ${expanded ? "rotate-90" : ""}`}>
                      ▶
                    </span>
                    <span>{t.title}</span>
                  </button>
                  {expanded && (
                    <div className="mb-2 ml-4 space-y-2 border-l border-zinc-200 pl-2 dark:border-zinc-800">
                      {t.groups.map((g) => (
                        <div key={g.label}>
                          <div className="px-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                            {g.label}
                          </div>
                          <ul>
                            {g.items.map((item) => (
                              <li key={item}>
                                <button
                                  type="button"
                                  onMouseEnter={(e) =>
                                    hoverStart(
                                      { name: item, section: t.sourceTitle, kind: g.kind, syllabusTopic: t.slug, inList: false },
                                      e.currentTarget,
                                    )
                                  }
                                  onMouseLeave={hoverEnd}
                                  onClick={() => {
                                    closeHover();
                                    setSelected({
                                      name: item,
                                      section: t.sourceTitle,
                                      kind: g.kind,
                                      syllabusTopic: t.slug,
                                      inList: false,
                                      id: ++nextId.current,
                                    });
                                  }}
                                  className="w-full rounded px-1 py-0.5 text-left text-zinc-600 hover:bg-zinc-100 hover:text-teal-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-teal-300"
                                >
                                  {item}
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
      {hovered && !selected && (
        <HoverBox
          hovered={hovered}
          onEnter={keepHover}
          onLeave={hoverEnd}
          onClose={closeHover}
          onResult={setStatus}
        />
      )}
      {dialog}
      {toast}
    </>
  );
}

/** The resources box shown beside the bar while you hover a condition. */
function HoverBox({
  hovered,
  onEnter,
  onLeave,
  onClose,
  onResult,
}: {
  hovered: Hovered;
  onEnter: () => void;
  onLeave: () => void;
  onClose: () => void;
  onResult: (result: ActionResult) => void;
}) {
  // Line the box up with the condition, but keep it between the header and the player bar.
  const header = document.querySelector<HTMLElement>("[data-site-header]")?.offsetHeight ?? 0;
  const player = document.querySelector<HTMLElement>("[data-player-bar]")?.offsetHeight ?? 0;
  const minTop = header + 8;
  const bottom = window.innerHeight - player - 8;
  const height = Math.min(560, bottom - minTop);
  const top = Math.max(minTop, Math.min(hovered.anchorTop - 16, bottom - height));

  return (
    <div
      role="dialog"
      aria-label={`Resources for ${hovered.entry.name}`}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onClick={(e) => {
        if ((e.target as Element).closest('a[href^="/"]')) onClose(); // e.g. "Open in reader"
      }}
      style={{ top, left: hovered.left, maxHeight: height }}
      className="fixed z-30 flex w-[min(36rem,calc(100vw-20rem))] overflow-hidden rounded-xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
    >
      <TopicResourcesPanel
        key={`${hovered.entry.section}|${hovered.entry.name}`}
        entry={hovered.entry}
        onResult={onResult}
        onClose={onClose}
        className="w-full"
      />
    </div>
  );
}
