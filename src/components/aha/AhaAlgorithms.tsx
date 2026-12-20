"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AHA, AHA_ALGORITHMS, AHA_GROUPS, ahaHref, findAhaAlgorithm, type AhaAlgorithm } from "@/lib/aha/algorithms";

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ");

const linkButton =
  "rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800";

/**
 * The AHA resuscitation algorithms: a list by group (adult, special circumstances, pediatric,
 * neonatal) and, with ?alg=<id>, one chart shown from cpr.heart.org with links to AHA's PDF, its text
 * version and the guideline part it comes from. Nothing is stored in the app: it needs to be online.
 */
export function AhaAlgorithms() {
  const params = useSearchParams();
  const current = findAhaAlgorithm(params.get("alg"));
  const [query, setQuery] = useState("");

  if (current) return <AhaViewer algorithm={current} />;

  const words = norm(query).split(/\s+/).filter(Boolean);
  const matches = (a: AhaAlgorithm) => words.every((w) => norm(`${a.title} ${a.group} ${a.part}`).includes(w));

  return (
    <div className="space-y-5">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Find an algorithm…"
        aria-label="Find an algorithm"
        className="w-full max-w-sm rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
      />
      {AHA_GROUPS.map((group) => {
        const items = AHA_ALGORITHMS.filter((a) => a.group === group && matches(a));
        if (!items.length) return null;
        return (
          <section key={group}>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">{group}</h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((a) => (
                <li key={a.id}>
                  <Link
                    href={ahaHref(a.id)}
                    className="block h-full rounded-lg border border-zinc-200 bg-white p-3 hover:border-teal-500 dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <span className="text-sm font-medium">{a.title}</span>
                    <span className="mt-1 block text-xs text-zinc-500">{a.part}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {AHA_ALGORITHMS.every((a) => !matches(a)) && <p className="text-sm text-zinc-500">No algorithm matches.</p>}
      <p className="text-xs text-zinc-500">
        From the{" "}
        <a href={AHA.source} target="_blank" rel="noreferrer" className="underline">
          {AHA.guidelines}
        </a>{" "}
        (list checked {AHA.checkedOn}). © American Heart Association: the charts are shown from cpr.heart.org, not copied.
      </p>
    </div>
  );
}

function AhaViewer({ algorithm: a }: { algorithm: AhaAlgorithm }) {
  const router = useRouter();
  const [zoomed, setZoomed] = useState(false);
  const [failed, setFailed] = useState(false);
  const index = AHA_ALGORITHMS.findIndex((x) => x.id === a.id);
  const prev = AHA_ALGORITHMS[index - 1];
  const next = AHA_ALGORITHMS[index + 1];

  // A new chart starts unzoomed, with a fresh try at loading its image.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- reset when the chart changes */
    setZoomed(false);
    setFailed(false);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [a.id]);

  // ← and → step through the charts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
      if (e.key === "ArrowLeft" && prev) router.push(ahaHref(prev.id), { scroll: false });
      if (e.key === "ArrowRight" && next) router.push(ahaHref(next.id), { scroll: false });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prev, next, router]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/algorithms" className="rounded-md border border-teal-600 px-3 py-1.5 text-sm font-medium text-teal-700 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-950">
          ☰ All algorithms
        </Link>
        {prev && (
          <Link href={ahaHref(prev.id)} scroll={false} className={linkButton} title={prev.title}>
            ← Previous
          </Link>
        )}
        {next && (
          <Link href={ahaHref(next.id)} scroll={false} className={linkButton} title={next.title}>
            Next →
          </Link>
        )}
      </div>
      <div>
        <h2 className="text-lg font-semibold">{a.title}</h2>
        <p className="text-sm text-zinc-500">
          {a.group} ·{" "}
          <a href={a.partUrl} target="_blank" rel="noreferrer" className="underline">
            {a.part}
          </a>
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <a href={a.pdf} target="_blank" rel="noreferrer" className={linkButton}>
          PDF on heart.org ↗
        </a>
        {a.textVersion && (
          <a href={a.textVersion} target="_blank" rel="noreferrer" className={linkButton}>
            Text version ↗
          </a>
        )}
        {!failed && (
          <button type="button" onClick={() => setZoomed((z) => !z)} className={linkButton}>
            {zoomed ? "Fit to width" : "Zoom in"}
          </button>
        )}
      </div>
      {failed ? (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">
          The chart didn&apos;t load from cpr.heart.org (it needs a connection). Open the PDF instead.
        </p>
      ) : (
        <div className={`rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 ${zoomed ? "overflow-auto" : ""}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- AHA's own image, shown from cpr.heart.org, not copied */}
          <img
            key={a.id}
            src={a.image}
            alt={a.title}
            onError={() => setFailed(true)}
            onClick={() => setZoomed((z) => !z)}
            className={zoomed ? "max-w-none cursor-zoom-out" : "mx-auto h-auto w-full max-w-4xl cursor-zoom-in"}
            style={zoomed ? { width: "200%" } : undefined}
          />
        </div>
      )}
      <p className="text-xs text-zinc-500">© American Heart Association. Shown from cpr.heart.org; the app keeps no copy.</p>
    </div>
  );
}
