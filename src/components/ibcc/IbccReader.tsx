"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { findIbccChapter, IBCC, IBCC_TITLE, ibccUrl, type IbccChapter } from "@/lib/ibcc/chapters";

const LAST_KEY = "ibcc-last-chapter";

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ");

/**
 * IBCC inside the app: its chapter list (by system, as on IBCC's contents page) beside the chosen
 * chapter's live page from emcrit.org in a frame. ?ch=<slug> opens a chapter; without it, the last
 * chapter you opened on this device.
 */
export function IbccReader() {
  const router = useRouter();
  const params = useSearchParams();
  const requested = findIbccChapter(params.get("ch"));
  const [last, setLast] = useState<IbccChapter | null>(null);
  const [query, setQuery] = useState("");
  const [listOpen, setListOpen] = useState(!params.get("ch"));
  // Full screen: only the chapter, over everything else, until Esc or the Close button.
  const [full, setFull] = useState(false);

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [full]);

  useEffect(() => {
    // Read after mount: localStorage isn't there in the server render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLast(findIbccChapter(localStorage.getItem(LAST_KEY)));
  }, []);

  const current = requested ?? last;

  useEffect(() => {
    if (requested) localStorage.setItem(LAST_KEY, requested.slug);
  }, [requested]);

  const open = (slug: string) => {
    router.push(`/textbooks/ibcc?ch=${encodeURIComponent(slug)}`, { scroll: false });
    if (window.matchMedia("(max-width: 1023px)").matches) setListOpen(false);
  };

  const words = norm(query).split(/\s+/).filter(Boolean);
  const matches = (c: IbccChapter) => words.every((w) => norm(`${c.title} ${c.slug}`).includes(w));

  const systems = useMemo(
    () =>
      IBCC.systems
        .map((s) => ({
          ...s,
          headings: s.headings
            .map((h) => ({ ...h, groups: h.groups.map((g) => ({ ...g, chapters: g.chapters.filter(matches) })).filter((g) => g.chapters.length) }))
            .filter((h) => h.groups.length),
        }))
        .filter((s) => s.headings.length),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query],
  );

  const chapterButton = (c: IbccChapter, key: string) => (
    <li key={key}>
      <button
        type="button"
        onClick={() => open(c.slug)}
        aria-current={current?.slug === c.slug ? "page" : undefined}
        className={`w-full rounded px-2 py-0.5 text-left text-sm ${
          current?.slug === c.slug
            ? "bg-teal-50 font-medium text-teal-800 dark:bg-teal-950 dark:text-teal-200"
            : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
        }`}
      >
        {c.title}
      </button>
    </li>
  );

  const list = (
    <nav aria-label="IBCC chapters" className="flex min-h-0 flex-col gap-2">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Find a chapter…"
        className="w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-zinc-700 dark:bg-zinc-900"
      />
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {systems.length === 0 && <p className="px-2 text-sm text-zinc-500">No chapter matches.</p>}
        {systems.map((s) => (
          <details key={s.name} open={words.length > 0 || s.headings.some((h) => h.groups.some((g) => g.chapters.some((c) => c.slug === current?.slug)))}>
            <summary className="cursor-pointer py-1 text-sm font-semibold">{s.name}</summary>
            {s.headings.map((h, hi) => (
              <div key={hi} className="mb-1 ml-2">
                {h.name && <p className="mt-1 text-xs font-medium uppercase tracking-wide text-zinc-500">{h.name}</p>}
                {h.groups.map((g, gi) => (
                  <div key={gi}>
                    {g.name && <p className="ml-1 mt-1 text-xs italic text-zinc-500">{g.name}</p>}
                    <ul>{g.chapters.map((c) => chapterButton(c, `${s.name}/${hi}/${gi}/${c.slug}`))}</ul>
                  </div>
                ))}
              </div>
            ))}
          </details>
        ))}
      </div>
    </nav>
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          onClick={() => setListOpen((o) => !o)}
          className="rounded-md border border-teal-600 px-3 py-1.5 font-medium text-teal-700 hover:bg-teal-50 lg:hidden dark:text-teal-300 dark:hover:bg-teal-950"
        >
          {listOpen ? "Hide chapters" : "☰ Chapters"}
        </button>
        <span className="font-medium">{current ? current.title : "Pick a chapter"}</span>
        {current && (
          <button
            type="button"
            onClick={() => {
              setFull(true);
              setListOpen(false);
            }}
            className="ml-auto rounded-md border border-zinc-300 px-3 py-1.5 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            ⤢ Full screen
          </button>
        )}
        {current && (
          <a
            href={ibccUrl(current.slug)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-teal-700 hover:underline dark:text-teal-300"
          >
            Open on emcrit.org ↗
          </a>
        )}
      </div>
      <div className="flex gap-3 lg:h-[calc(100dvh-12rem)]">
        <div className={`${listOpen ? "flex" : "hidden"} max-h-[70vh] w-full shrink-0 flex-col lg:flex lg:max-h-none lg:w-72`}>{list}</div>
        <div
          className={
            full
              ? "fixed inset-0 z-50 flex flex-col bg-white dark:bg-zinc-950"
              : `${listOpen ? "hidden" : "flex"} min-w-0 flex-1 flex-col lg:flex`
          }
        >
          {full && current && (
            <div className="flex items-center gap-2 border-b border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700">
              <span className="min-w-0 flex-1 truncate font-medium">{current.title}</span>
              <button
                type="button"
                onClick={() => setFull(false)}
                className="rounded-md border border-teal-600 px-3 py-1 font-medium text-teal-700 dark:text-teal-300"
              >
                ✕ Close
              </button>
            </div>
          )}
          {current ? (
            <iframe
              key={current.slug}
              src={ibccUrl(current.slug)}
              title={`IBCC: ${current.title}`}
              className={
                full
                  ? "min-h-0 w-full flex-1 bg-white"
                  : "h-[calc(100dvh-7rem)] w-full rounded-md border border-zinc-300 bg-white lg:h-full dark:border-zinc-700"
              }
              referrerPolicy="no-referrer-when-downgrade"
            />
          ) : (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Choose a chapter from the list.</p>
          )}
        </div>
      </div>
      <p className="text-xs text-zinc-500">
        {IBCC_TITLE} by Josh Farkas, shown live from{" "}
        <a href="https://emcrit.org/ibcc/toc/" target="_blank" rel="noopener noreferrer" className="underline">
          emcrit.org
        </a>
        . Chapter list as of {IBCC.fetchedOn}. Needs a connection; not available offline.{" "}
        <Link href="/textbooks" className="underline">
          Back to the other textbooks
        </Link>
      </p>
    </div>
  );
}
