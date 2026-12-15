"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useIsOwner } from "@/components/auth/AuthGate";
import { uploadGuidelinePdf, useGuidelinePdfs } from "@/lib/guidelines/client";

type Item = { id: string; topic: string; body: string; year: number };

/** What a publisher page sends: one guideline's PDF bytes. */
type PdfMessage = { type: "fcp-guideline-pdf"; id: string; data: ArrayBuffer };

const isPdfMessage = (d: unknown): d is PdfMessage =>
  !!d && typeof d === "object" && (d as PdfMessage).type === "fcp-guideline-pdf" && typeof (d as PdfMessage).id === "string" &&
  (d as PdfMessage).data instanceof ArrayBuffer;

const looksLikePdf = (buf: ArrayBuffer) => new TextDecoder().decode(buf.slice(0, 5)) === "%PDF-";

/**
 * Owner-only page (/guidelines/import, not in the tabs) that takes guideline PDFs from publisher
 * pages and puts them in the bucket, for publishers that block scripts (Cloudflare) and browsers
 * that ask where to save each download.
 *
 * How: "Open" opens the publisher's page in a new window from here. On that page, the PDF is fetched
 * (same origin, so the browser's cookies and Cloudflare clearance apply) and sent back with
 *   window.opener.postMessage({ type: "fcp-guideline-pdf", id, data: arrayBuffer }, "<this origin>", [arrayBuffer])
 * This page accepts it only from a window it opened, checks it's a PDF, and uploads it as
 * guidelines/<id>.pdf with your sign-in.
 */
export function GuidelineImport({ guidelines }: { guidelines: Item[] }) {
  const isOwner = useIsOwner();
  const pdfs = useGuidelinePdfs();
  const opened = useRef(new Set<Window>());
  const [url, setUrl] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const add = (line: string) => setLog((l) => [`${new Date().toLocaleTimeString("en-ZA")} ${line}`, ...l].slice(0, 200));
  const ids = new Set(guidelines.map((g) => g.id));
  const { reload } = pdfs;

  useEffect(() => {
    if (!isOwner) return;
    const onMessage = (e: MessageEvent) => {
      if (!isPdfMessage(e.data)) return;
      const fromOurs = [...opened.current].some((w) => w === e.source);
      if (!fromOurs) return add(`Ignored a PDF from ${e.origin}: not a window opened here.`);
      const { id, data } = e.data;
      if (!ids.has(id)) return add(`Ignored ${id}: not a guideline id.`);
      if (!looksLikePdf(data)) return add(`Ignored ${id} from ${e.origin}: not a PDF.`);
      add(`Uploading ${id} (${(data.byteLength / 1e6).toFixed(1)} MB) from ${e.origin}…`);
      uploadGuidelinePdf(id, new Blob([data], { type: "application/pdf" })).then(
        () => {
          add(`✓ ${id} uploaded.`);
          reload();
          (e.source as Window | null)?.postMessage({ type: "fcp-guideline-pdf-saved", id }, e.origin);
        },
        (err: unknown) => add(`✗ ${id} failed: ${err instanceof Error ? err.message : String(err)}`),
      );
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ids and add are stable for the page's life
  }, [isOwner, reload]);

  if (!isOwner) return <p className="text-sm text-zinc-500">Only the owner can import guideline PDFs.</p>;

  const open = () => {
    const target = url.trim();
    if (!/^https?:\/\//.test(target)) return add("Enter an http(s) address.");
    const w = window.open(target, "_blank");
    if (!w) return add("The browser blocked the new window.");
    opened.current.add(w);
    add(`Opened ${target}`);
  };

  const missing = guidelines.filter((g) => !pdfs.ids?.has(g.id));
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Import guideline PDFs</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Opens a publisher&apos;s page in a new window; that page sends the PDF back here and it&apos;s uploaded to the bucket. Back to{" "}
          <Link href="/guidelines" className="text-teal-700 hover:underline dark:text-teal-300">
            Treatment guidelines
          </Link>
          .
        </p>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          open();
        }}
        className="flex flex-wrap gap-2"
      >
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://publisher.example/guideline"
          aria-label="Publisher page"
          className="w-[32rem] max-w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button type="submit" className="rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700">
          Open
        </button>
      </form>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {pdfs.ids ? `${guidelines.length - missing.length} of ${guidelines.length} have a PDF.` : "Loading…"}{" "}
        {pdfs.ids && missing.length > 0 && <>Missing: {missing.map((g) => g.id).join(", ")}</>}
      </p>
      <ul id="import-log" className="space-y-1 font-mono text-xs text-zinc-700 dark:text-zinc-300">
        {log.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
    </div>
  );
}
