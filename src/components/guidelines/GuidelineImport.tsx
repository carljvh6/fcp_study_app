"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useIsOwner } from "@/components/auth/AuthGate";
import { authFetch } from "@/lib/firebase/auth-fetch";
import { uploadGuidelinePdf, useGuidelinePdfs } from "@/lib/guidelines/client";

type Item = { id: string; topic: string; body: string; year: number };

const looksLikePdf = async (blob: Blob) => new TextDecoder().decode(await blob.slice(0, 5).arrayBuffer()) === "%PDF-";

/**
 * Owner-only page (/guidelines/import, not in the tabs) that fills the bucket with guideline PDFs.
 * The server finds and downloads each PDF (/api/guidelines/pdf, same steps as
 * scripts/download_guideline_pdfs.py), and this page uploads it to guidelines/<id>.pdf with your
 * sign-in. "Fetch all missing" goes through every guideline without a PDF; "Fetch from address"
 * takes one guideline's PDF (or article page) address you found yourself.
 */
export function GuidelineImport({ guidelines }: { guidelines: Item[] }) {
  const isOwner = useIsOwner();
  const pdfs = useGuidelinePdfs();
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const stop = useRef(false);
  const [id, setId] = useState(guidelines[0]?.id ?? "");
  const [url, setUrl] = useState("");
  const add = (line: string) => setLog((l) => [`${new Date().toLocaleTimeString("en-ZA")} ${line}`, ...l].slice(0, 400));

  if (!isOwner) return <p className="text-sm text-zinc-500">Only the owner can import guideline PDFs.</p>;

  /** Fetch one guideline's PDF through the server and upload it. True if it worked. */
  const fetchOne = async (gid: string, from?: string) => {
    add(`${gid}: looking${from ? ` at ${from}` : ""}…`);
    try {
      const res = await authFetch(`/api/guidelines/pdf?${new URLSearchParams(from ? { id: gid, url: from } : { id: gid })}`);
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string; log?: string[] };
        add(`✗ ${gid}: ${err.error ?? `HTTP ${res.status}`}${err.log?.length ? ` (${err.log.slice(-3).join("; ")})` : ""}`);
        return false;
      }
      if (res.headers.get("Content-Type")?.includes("application/json")) {
        const saved = (await res.json()) as { saved?: boolean; size?: number; source?: string };
        if (saved.saved) {
          add(`✓ ${gid}: ${((saved.size ?? 0) / 1e6).toFixed(1)} MB from ${saved.source ?? "?"}`);
          return true;
        }
      }
      const blob = await res.blob();
      if (!(await looksLikePdf(blob))) {
        add(`✗ ${gid}: the server's answer isn't a PDF.`);
        return false;
      }
      await uploadGuidelinePdf(gid, new Blob([blob], { type: "application/pdf" }));
      add(`✓ ${gid}: ${(blob.size / 1e6).toFixed(1)} MB from ${decodeURI(res.headers.get("X-Pdf-Source") ?? "?")}`);
      return true;
    } catch (err) {
      add(`✗ ${gid}: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  };

  const missing = guidelines.filter((g) => !pdfs.ids?.has(g.id));

  const fetchAll = async () => {
    setBusy(true);
    stop.current = false;
    let ok = 0;
    const todo = missing.map((g) => g.id);
    for (const [i, gid] of todo.entries()) {
      if (stop.current) {
        add("Stopped.");
        break;
      }
      add(`(${i + 1}/${todo.length})`);
      if (await fetchOne(gid)) ok += 1;
    }
    add(`Done: ${ok} of ${todo.length} uploaded.`);
    pdfs.reload();
    setBusy(false);
  };

  const fetchFrom = async () => {
    setBusy(true);
    if (await fetchOne(id, url.trim())) setUrl("");
    pdfs.reload();
    setBusy(false);
  };

  const field = "rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900";
  const button = "rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50";
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Import guideline PDFs</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          The server finds and downloads each guideline&apos;s PDF; it&apos;s then uploaded to the bucket with your sign-in. Back to{" "}
          <Link href="/guidelines" className="text-teal-700 hover:underline dark:text-teal-300">
            Treatment guidelines
          </Link>
          .
        </p>
      </div>

      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {pdfs.ids ? `${guidelines.length - missing.length} of ${guidelines.length} have a PDF.` : "Loading…"}
      </p>

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || !pdfs.ids || missing.length === 0} onClick={() => void fetchAll()} className={button}>
          Fetch all missing ({missing.length})
        </button>
        {busy && (
          <button type="button" onClick={() => (stop.current = true)} className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700">
            Stop
          </button>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (/^https?:\/\//.test(url.trim())) void fetchFrom();
        }}
        className="flex flex-wrap gap-2"
      >
        <select value={id} onChange={(e) => setId(e.target.value)} aria-label="Guideline" className={field}>
          {guidelines.map((g) => (
            <option key={g.id} value={g.id}>
              {pdfs.ids?.has(g.id) ? "✓ " : ""}
              {g.id}: {g.topic} ({g.body} {g.year})
            </option>
          ))}
        </select>
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="PDF or article page address"
          aria-label="PDF address"
          className={`${field} w-[28rem] max-w-full`}
        />
        <button type="submit" disabled={busy} className={button}>
          Fetch from address
        </button>
      </form>

      {pdfs.ids && missing.length > 0 && <p className="text-xs text-zinc-500">Missing: {missing.map((g) => g.id).join(", ")}</p>}

      <ul id="import-log" className="space-y-1 font-mono text-xs text-zinc-700 dark:text-zinc-300">
        {log.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
    </div>
  );
}
