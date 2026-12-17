"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useIsOwner } from "@/components/auth/AuthGate";
import { ShareButton } from "@/components/uploads/ShareButton";
import { hostOf, resourceMeta, useOpenResource } from "@/components/uploads/shared";
import { guidelinePdfBlob, uploadGuidelinePdf, useGuidelinePdfs } from "@/lib/guidelines/client";
import type { Guideline } from "@/lib/guidelines/data";
import { useUploads } from "@/lib/uploads/client";

const chip = (active: boolean) =>
  `rounded-full border px-3 py-1 text-sm ${
    active
      ? "border-teal-600 bg-teal-600 text-white"
      : "border-zinc-300 text-zinc-700 hover:border-teal-500 dark:border-zinc-700 dark:text-zinc-300"
  }`;

/**
 * The Treatment guidelines tab: the curated list (src/lib/guidelines/data.ts) grouped by system,
 * with system, South Africa, PDF and text filters, your own saved guideline links above it, and
 * the guideline PDFs from the bucket shown in a viewer.
 */
export function GuidelineBrowser({ guidelines, systems }: { guidelines: Guideline[]; systems: string[] }) {
  const [system, setSystem] = useState<string | null>(null);
  const [saOnly, setSaOnly] = useState(false);
  const [pdfOnly, setPdfOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [viewing, setViewing] = useState<Guideline | null>(null);
  const pdfs = useGuidelinePdfs();
  const isOwner = useIsOwner();
  const hasPdf = (g: Guideline) => !!pdfs.ids?.has(g.id);

  const q = query.trim().toLowerCase();
  const matches = (g: Guideline) =>
    (!saOnly || g.sa) &&
    (!pdfOnly || hasPdf(g)) &&
    (!q || [g.topic, g.title, g.body, g.note, String(g.year), ...g.systems].join(" ").toLowerCase().includes(q));
  const filtered = guidelines.filter(matches);

  const groups = (system ? [system] : systems)
    .map((s) => ({ system: s, items: filtered.filter((g) => g.systems[0] === s || (system !== null && g.systems.includes(s))) }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="space-y-6">
      <MyGuidelines query={q} />

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search: sepsis, KDIGO, 2025…"
            aria-label="Search guidelines"
            className="w-64 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
          <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
            <input type="checkbox" checked={saOnly} onChange={(e) => setSaOnly(e.target.checked)} />
            🇿🇦 South African only
          </label>
          {pdfs.ids && pdfs.ids.size > 0 && (
            <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
              <input type="checkbox" checked={pdfOnly} onChange={(e) => setPdfOnly(e.target.checked)} />
              📄 With PDF only ({guidelines.filter(hasPdf).length})
            </label>
          )}
          {isOwner && <BulkUpload guidelines={guidelines} onDone={pdfs.reload} />}
        </div>
        {pdfs.error && !isOwner && (
          <p className="text-sm text-zinc-500">The PDFs are only for people the owner lets read the textbooks; the links still work.</p>
        )}
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="System">
          <button type="button" role="tab" aria-selected={system === null} onClick={() => setSystem(null)} className={chip(system === null)}>
            All ({filtered.length})
          </button>
          {systems.map((s) => {
            const n = filtered.filter((g) => g.systems.includes(s)).length;
            return (
              <button key={s} type="button" role="tab" aria-selected={system === s} onClick={() => setSystem(s)} className={chip(system === s)} disabled={n === 0 && system !== s}>
                {s} ({n})
              </button>
            );
          })}
        </div>
      </div>

      {groups.length === 0 ? (
        <p className="text-sm text-zinc-500">Nothing matches.</p>
      ) : (
        groups.map((group) => (
          <section key={group.system} className="space-y-2">
            <h2 className="text-lg font-semibold">{group.system}</h2>
            <ul className="grid gap-3 md:grid-cols-2">
              {group.items.map((g) => (
                <GuidelineCard
                  key={g.id}
                  guideline={g}
                  current={group.system}
                  onSystem={setSystem}
                  hasPdf={hasPdf(g)}
                  onRead={() => setViewing(g)}
                  canUpload={isOwner}
                  onUploaded={pdfs.reload}
                />
              ))}
            </ul>
          </section>
        ))
      )}

      {viewing && <PdfViewer guideline={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

function GuidelineCard({
  guideline: g,
  current,
  onSystem,
  hasPdf,
  onRead,
  canUpload,
  onUploaded,
}: {
  guideline: Guideline;
  current: string;
  onSystem: (s: string) => void;
  hasPdf: boolean;
  onRead: () => void;
  canUpload: boolean;
  onUploaded: () => void;
}) {
  const others = g.systems.filter((s) => s !== current);
  return (
    <li className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-medium">
          {g.sa && <span title="South African guideline">🇿🇦 </span>}
          {g.topic}
        </h3>
        <span className="shrink-0 rounded bg-zinc-100 px-2 py-0.5 text-xs font-medium tabular-nums text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
          {g.body} · {g.year}
        </span>
      </div>
      <a
        href={g.url}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-1 block text-sm text-teal-700 hover:underline dark:text-teal-300"
      >
        {g.title} ↗
      </a>
      {g.note && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{g.note}</p>}
      {(hasPdf || canUpload) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {hasPdf && (
            <button type="button" onClick={onRead} className="rounded-md bg-teal-600 px-3 py-1 text-sm font-medium text-white hover:bg-teal-700">
              📄 Read PDF
            </button>
          )}
          {canUpload && <AttachPdf id={g.id} replace={hasPdf} onDone={onUploaded} />}
        </div>
      )}
      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
        <span>{g.url.includes("pubmed.ncbi.nlm.nih.gov/?term=") ? "PubMed search" : hostOf(g.url)}</span>
        {others.length > 0 && (
          <>
            <span>· also in</span>
            {others.map((s) => (
              <button key={s} type="button" onClick={() => onSystem(s)} className="hover:text-teal-700 hover:underline dark:hover:text-teal-300">
                {s}
              </button>
            ))}
          </>
        )}
      </p>
    </li>
  );
}

/** Links you saved with the type "Treatment guidelines" (Add resource), newest first. */
function MyGuidelines({ query }: { query: string }) {
  const { data, error } = useUploads();
  const { open, problem } = useOpenResource();
  const mine = useMemo(() => (data ?? []).filter((r) => r.kind === "link" && r.linkCategory === "guideline"), [data]);
  const shown = mine.filter(
    (r) => !query || [r.title, r.notes, r.url, ...r.topics.map((t) => t.name)].join(" ").toLowerCase().includes(query),
  );

  return (
    <section className="rounded-lg border border-teal-200 bg-teal-50/50 p-4 dark:border-teal-900 dark:bg-teal-950/30">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">📋 Your saved guidelines {data && <span className="font-normal text-zinc-500">({mine.length})</span>}</h2>
        <Link href="/add-resource?link=guideline" className="rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700">
          + Add a guideline
        </Link>
      </div>
      {problem && <p className="mt-2 text-sm text-rose-600">{problem}</p>}
      {error ? (
        <p className="mt-2 text-sm text-rose-600">Couldn&apos;t load your guidelines: {error}</p>
      ) : !data ? (
        <p className="mt-2 text-sm text-zinc-500">Loading…</p>
      ) : mine.length === 0 ? (
        <p className="mt-2 text-sm text-zinc-500">
          None yet. Add a link (and its PDF, if you have it) with the type “Treatment guidelines” and it shows up here.
        </p>
      ) : shown.length === 0 ? (
        <p className="mt-2 text-sm text-zinc-500">None of yours match.</p>
      ) : (
        <ul className="mt-2 divide-y divide-teal-100 dark:divide-teal-900">
          {shown.map((r) => (
            <li key={r.id} className="py-2">
              <button type="button" onClick={() => open(r)} className="text-left text-sm font-medium text-teal-700 hover:underline dark:text-teal-300">
                {r.title || r.url}
              </button>
              <p className="text-xs text-zinc-500">
                {resourceMeta(r)}
                {r.topics.length > 0 && ` · ${r.topics.map((t) => t.name).join(", ")}`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Owner: attach or replace one guideline's PDF (any file name). */
function AttachPdf({ id, replace, onDone }: { id: string; replace: boolean; onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const upload = (file: File | undefined) => {
    if (!file) return;
    setStatus("0%");
    uploadGuidelinePdf(id, file, (sent, total) => setStatus(`${Math.round((sent / total) * 100)}%`)).then(
      () => {
        setStatus(null);
        onDone();
      },
      (err: unknown) => setStatus(`Failed: ${err instanceof Error ? err.message : String(err)}`),
    );
  };
  return (
    <>
      <input ref={input} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="rounded-md border border-zinc-300 px-2 py-1 text-xs text-zinc-600 hover:border-teal-500 dark:border-zinc-700 dark:text-zinc-300"
      >
        {replace ? "Replace PDF" : "＋ Attach PDF"}
      </button>
      {status && <span className="text-xs text-zinc-500">{status}</span>}
    </>
  );
}

/**
 * Owner: upload many PDFs at once, each named <id>.pdf (as scripts/download_guideline_pdfs.py
 * saves them in docs/guidelines/). Files whose name isn't a guideline id are skipped.
 */
function BulkUpload({ guidelines, onDone }: { guidelines: Guideline[]; onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const run = async (files: File[]) => {
    const ids = new Set(guidelines.map((g) => g.id));
    const matched = files.filter((f) => ids.has(f.name.replace(/\.pdf$/i, "")));
    const skipped = files.filter((f) => !matched.includes(f) && !f.name.startsWith("_"));
    let done = 0;
    const failed: string[] = [];
    for (const file of matched) {
      setStatus(`Uploading ${done + 1} of ${matched.length}: ${file.name}`);
      try {
        await uploadGuidelinePdf(file.name.replace(/\.pdf$/i, ""), file);
      } catch {
        failed.push(file.name);
      }
      done += 1;
    }
    onDone();
    setStatus(
      [
        `Uploaded ${matched.length - failed.length} PDF${matched.length - failed.length === 1 ? "" : "s"}.`,
        failed.length ? `Failed: ${failed.join(", ")}.` : "",
        skipped.length ? `Skipped (name isn't a guideline id): ${skipped.map((f) => f.name).join(", ")}.` : "",
      ]
        .filter(Boolean)
        .join(" "),
    );
  };
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) void run(files);
        }}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        title="Pick the files in docs/guidelines/ (named <id>.pdf by scripts/download_guideline_pdfs.py)"
        className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:border-teal-500 dark:border-zinc-700"
      >
        ⬆️ Upload PDFs
      </button>
      {status && <span className="basis-full text-sm text-zinc-600 dark:text-zinc-400">{status}</span>}
    </>
  );
}

/** The guideline's PDF in the browser's own viewer, filling the window. Esc closes it. */
function PdfViewer({ guideline: g, onClose }: { guideline: Guideline; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [pdf, setPdf] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;
    let live = true;
    guidelinePdfBlob(g.id).then(
      (blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (!live) return;
        setUrl(objectUrl);
        setPdf(new File([blob], `${g.id}.pdf`, { type: "application/pdf" }));
      },
      (err: unknown) => live && setError(err instanceof Error ? err.message : String(err)),
    );
    return () => {
      live = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [g.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const button = "rounded-md border border-zinc-300 px-3 py-1 text-sm hover:border-teal-500 dark:border-zinc-700";
  return (
    <div role="dialog" aria-modal="true" aria-label={g.title} className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-zinc-950">
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 px-4 py-2 dark:border-zinc-800">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{g.topic}</p>
          <p className="truncate text-xs text-zinc-500">
            {g.body} {g.year} · {g.title}
          </p>
        </div>
        {url && (
          <>
            <a href={url} target="_blank" rel="noopener noreferrer" className={button}>
              Open in new tab
            </a>
            <a href={url} download={`${g.id}.pdf`} className={button}>
              Download
            </a>
            {pdf && <ShareButton title={g.title} getFile={() => Promise.resolve(pdf)} className={button} />}
          </>
        )}
        <button type="button" onClick={onClose} className={button}>
          ✕ Close
        </button>
      </div>
      {error ? (
        <p className="p-6 text-sm text-rose-600">Couldn&apos;t open the PDF: {error}</p>
      ) : !url ? (
        <p className="p-6 text-sm text-zinc-500">Loading the PDF…</p>
      ) : (
        <iframe src={url} title={g.title} className="w-full flex-1" />
      )}
    </div>
  );
}
