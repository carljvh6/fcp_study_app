"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { INDEX_CHANGED } from "@/components/textbooks/SearchIndexDownload";
import { MATCH_END, MATCH_START, type TextbookHit, type TextbookSearchResult } from "@/lib/device-search/shared";

const MATCH = new RegExp(`${MATCH_START}(.*?)${MATCH_END}`, "g");

/**
 * Search box for the Textbooks tab: finds pages in the books and opens the reader at a result.
 * Searching runs on this device, in the downloaded search index (see SearchIndexDownload).
 */
export function TextbookSearch({ books }: { books: { slug: string; title: string }[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [book, setBook] = useState("");
  const [result, setResult] = useState<{ key: string; data: TextbookSearchResult } | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // Bumped when the search index is downloaded or removed, to search again.
  const [indexVersion, setIndexVersion] = useState(0);
  useEffect(() => {
    const bump = () => setIndexVersion((v) => v + 1);
    window.addEventListener(INDEX_CHANGED, bump);
    return () => window.removeEventListener(INDEX_CHANGED, bump);
  }, []);

  const q = query.trim();
  const key = `${book}|${q}|${indexVersion}`;

  // Search as you type, a moment after the typing stops.
  useEffect(() => {
    if (q.length < 2) return;
    let live = true;
    const timer = setTimeout(() => {
      // The search code (and SQLite's WebAssembly) loads on the first search.
      import("@/lib/device-search/client")
        .then(({ searchOnDevice }) => searchOnDevice(q, book || undefined))
        .then((data) => live && setResult({ key, data }))
        .catch((err: unknown) => live && setResult({ key, data: { ok: false, error: String(err) } }));
    }, 150);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, book, key]);

  // Close the results when you click elsewhere on the page.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const current = q.length >= 2 && result?.key === key ? result.data : null;
  const searching = q.length >= 2 && !current;

  const go = (hit: TextbookHit) => {
    setActive(`${hit.book}:${hit.page}`);
    setOpen(false);
    router.push(`/textbooks?book=${hit.book}&page=${hit.page}&from=search`);
  };

  return (
    <div ref={boxRef} className="relative">
      <div className="flex gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
            if (e.key === "Enter" && current?.ok && current.hits[0]) go(current.hits[0]);
          }}
          placeholder='Search the textbooks, e.g. artemether or "nephrotic syndrome"'
          aria-label="Search the textbooks"
          className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <select
          value={book}
          onChange={(e) => {
            setBook(e.target.value);
            setOpen(true);
          }}
          aria-label="Which book to search"
          className="rounded-md border border-zinc-300 bg-white px-2 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        >
          <option value="">Both books</option>
          {books.map((b) => (
            <option key={b.slug} value={b.slug}>
              {b.title}
            </option>
          ))}
        </select>
      </div>

      {open && q.length >= 2 && (
        <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-[60vh] overflow-y-auto rounded-lg border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
          {searching && <p className="px-4 py-3 text-sm text-zinc-500">Searching…</p>}
          {current && !current.ok && <p className="px-4 py-3 text-sm text-rose-600">{current.error}</p>}
          {current?.ok && current.hits.length === 0 && (
            <p className="px-4 py-3 text-sm text-zinc-500">No pages match “{q}”.</p>
          )}
          {current?.ok && current.hits.length > 0 && (
            <>
              <p className="border-b border-zinc-100 px-4 py-2 text-xs text-zinc-500 dark:border-zinc-800">
                {current.total} {current.total === 1 ? "page matches" : "pages match"}
                {current.total > current.hits.length && `, showing the best ${current.hits.length}`}. Click one
                to open it.
              </p>
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {current.hits.map((hit) => (
                  <li key={`${hit.book}:${hit.page}`}>
                    <button
                      type="button"
                      onClick={() => go(hit)}
                      className={`block w-full px-4 py-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800 ${
                        active === `${hit.book}:${hit.page}` ? "bg-teal-50 dark:bg-teal-950" : ""
                      }`}
                    >
                      <span className="text-xs font-medium text-zinc-500">
                        {hit.bookLabel} · PDF page {hit.page}
                      </span>
                      <span className="mt-0.5 block text-sm text-zinc-700 dark:text-zinc-300">
                        <Snippet text={hit.snippet} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Snippet({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(MATCH)) {
    parts.push(text.slice(last, m.index));
    parts.push(
      <mark key={m.index} className="rounded bg-amber-200 px-0.5 text-zinc-900 dark:bg-amber-500/40 dark:text-zinc-100">
        {m[1]}
      </mark>,
    );
    last = m.index + m[0].length;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}
