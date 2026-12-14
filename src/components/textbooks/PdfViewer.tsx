"use client";

import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useMemo, useRef, useState } from "react";
import { fetchRange, getOfflineCopy, resolveBookPath } from "@/lib/textbook-storage";
import { findTextbook } from "@/lib/textbooks";

/**
 * Renders a textbook with PDF.js (Android Chrome can't show PDFs inline). Loaded only on the
 * Textbooks page (next/dynamic), so PDF.js and its worker never weigh down other pages.
 *
 * The book comes from this device's offline copy if there is one, else from Firebase Storage in
 * ranges, so opening a 300 MB book at page 2000 only downloads what that page needs.
 * Only pages near the viewport are drawn; the rest are empty slots of the same size.
 */

/** Bytes fetched first: the start of the file, and the total size from Content-Range. */
const INITIAL_BYTES = 256 * 1024;
const RANGE_CHUNK = 512 * 1024;
/** Space between pages, in px. */
const GAP = 12;
/** Draw pages within this many px above and below what's on screen. */
const OVERSCAN = 1200;
const ZOOMS = [0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 3];
const ZOOM_KEY = "textbook-zoom";

type Loaded = { doc: PDFDocumentProxy; source: "device" | "online"; aspect: number };

async function openBook(slug: string, signal: AbortSignal): Promise<Loaded> {
  const book = findTextbook(slug);
  if (!book) throw new Error("Unknown book.");
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";

  // Feeds PDF.js the ranges it asks for, from a Blob (the offline copy) or from Storage.
  class Transport extends pdfjs.PDFDataRangeTransport {
    constructor(
      length: number,
      initial: Uint8Array,
      private readonly read: (begin: number, end: number) => Promise<Uint8Array>,
    ) {
      super(length, initial);
    }
    requestDataRange(begin: number, end: number) {
      this.read(begin, end).then(
        (chunk) => this.onDataRange(begin, chunk),
        (err) => console.warn("Couldn't load part of the book:", err),
      );
    }
  }

  let transport: InstanceType<typeof pdfjs.PDFDataRangeTransport>;
  let source: Loaded["source"];
  const local = await getOfflineCopy(book);
  if (local) {
    const read = async (begin: number, end: number) => new Uint8Array(await local.slice(begin, end).arrayBuffer());
    transport = new Transport(local.size, await read(0, Math.min(INITIAL_BYTES, local.size)), read);
    source = "device";
  } else {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      throw new Error("You're offline and this book isn't downloaded to this device.");
    }
    const path = await resolveBookPath(book);
    const first = await fetchRange(path, 0, INITIAL_BYTES, signal);
    const read = async (begin: number, end: number) => (await fetchRange(path, begin, end, signal)).data;
    transport = new Transport(first.total, first.data, read);
    source = "online";
  }

  const task = pdfjs.getDocument({
    range: transport,
    rangeChunkSize: RANGE_CHUNK,
    disableAutoFetch: true, // only fetch what's being shown
    disableStream: true,
    cMapUrl: "/pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    wasmUrl: "/pdfjs/wasm/",
  });
  signal.addEventListener("abort", () => void task.destroy());
  const doc = await task.promise;
  const first = (await doc.getPage(1)).getViewport({ scale: 1 });
  return { doc, source, aspect: first.height / first.width };
}

export default function PdfViewer({
  slug,
  initialPage,
  onPageChange,
}: {
  slug: string;
  /** Page to open at; null for page 1; undefined while that's still being worked out. */
  initialPage: number | null | undefined;
  /** Called with the page in view, once the book is open at its first page and as you scroll. */
  onPageChange?: (page: number) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<{ slug: string; value?: Loaded; error?: string } | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [scrollTop, setScrollTop] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pageInput, setPageInput] = useState("");

  useEffect(() => {
    const saved = Number(localStorage.getItem(ZOOM_KEY));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off restore from localStorage
    if (ZOOMS.includes(saved)) setZoom(saved);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let doc: PDFDocumentProxy | null = null;
    openBook(slug, controller.signal).then(
      (value) => {
        doc = value.doc;
        if (!controller.signal.aborted) setLoaded({ slug, value });
      },
      (err: unknown) => {
        if (!controller.signal.aborted) setLoaded({ slug, error: err instanceof Error ? err.message : String(err) });
      },
    );
    return () => {
      controller.abort();
      void doc?.destroy();
    };
  }, [slug]);

  // Track the viewer's size (it changes with the window, the player bar and read mode).
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setSize({ width: el.clientWidth, height: el.clientHeight }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const current = loaded?.slug === slug ? loaded : null;
  const book = current?.value;
  const numPages = book?.doc.numPages ?? 0;
  // Every page gets a slot of page 1's shape; textbook pages are all the same size.
  const pageWidth = Math.max(100, Math.min(size.width - 16, 1000) * zoom);
  const pageHeight = book ? Math.round(pageWidth * book.aspect) : 0;
  const slot = pageHeight + GAP;

  // Open at the requested page once the book is laid out.
  const opened = useRef<string | null>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el || !book || !slot || initialPage === undefined || opened.current === slug) return;
    opened.current = slug;
    const page = initialPage && initialPage >= 1 && initialPage <= numPages ? initialPage : 1;
    el.scrollTop = (page - 1) * slot;
  }, [book, slot, slug, initialPage, numPages]);

  // Keep the same page in view when zooming. Only once pages have a size: before the book loads the
  // slot is just the gap, and scaling from that sent the reader to the end of the book.
  const previousSlot = useRef(0);
  useEffect(() => {
    const el = scroller.current;
    if (!pageHeight) {
      previousSlot.current = 0;
      return;
    }
    if (el && previousSlot.current && previousSlot.current !== slot) {
      el.scrollTop = (el.scrollTop / previousSlot.current) * slot;
    }
    previousSlot.current = slot;
  }, [slot, pageHeight]);

  const visible = useMemo(() => {
    if (!slot || !numPages) return [];
    const first = Math.max(1, Math.floor((scrollTop - OVERSCAN) / slot) + 1);
    const last = Math.min(numPages, Math.ceil((scrollTop + size.height + OVERSCAN) / slot));
    return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i);
  }, [scrollTop, size.height, slot, numPages]);

  const currentPage = slot ? Math.min(numPages, Math.floor((scrollTop + size.height / 3) / slot) + 1) : 1;

  // Report the page in view. Not before the book is open at its first page, which would report page 1.
  const onPage = useRef(onPageChange);
  useEffect(() => {
    onPage.current = onPageChange;
  }, [onPageChange]);
  useEffect(() => {
    if (book && numPages && opened.current === slug && scroller.current?.scrollTop === scrollTop) {
      onPage.current?.(currentPage);
    }
  }, [book, numPages, slug, slot, scrollTop, currentPage]);

  const goTo = (page: number) => {
    const el = scroller.current;
    if (el && slot) el.scrollTop = (Math.min(Math.max(1, page), numPages) - 1) * slot;
  };

  const changeZoom = (step: number) => {
    const index = Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.indexOf(zoom) + step));
    setZoom(ZOOMS[index]);
    localStorage.setItem(ZOOM_KEY, String(ZOOMS[index]));
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-3 py-1.5 text-sm dark:border-zinc-800 dark:bg-zinc-900">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(pageInput);
            if (Number.isInteger(n)) goTo(n);
            setPageInput("");
          }}
          className="flex items-center gap-1.5"
        >
          <label className="text-zinc-500" htmlFor="pdf-page">
            Page
          </label>
          <input
            id="pdf-page"
            inputMode="numeric"
            value={pageInput}
            placeholder={numPages ? String(currentPage) : "–"}
            onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ""))}
            className="w-16 rounded border border-zinc-300 bg-white px-1.5 py-0.5 tabular-nums dark:border-zinc-700 dark:bg-zinc-950"
          />
          <span className="tabular-nums text-zinc-500">of {numPages || "…"}</span>
        </form>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => changeZoom(-1)} aria-label="Zoom out" className="rounded px-2 hover:bg-zinc-200 dark:hover:bg-zinc-800">
            −
          </button>
          <span className="w-12 text-center tabular-nums text-zinc-500">{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => changeZoom(1)} aria-label="Zoom in" className="rounded px-2 hover:bg-zinc-200 dark:hover:bg-zinc-800">
            +
          </button>
        </div>
        {book && (
          <span className="ml-auto text-xs text-zinc-500">
            {book.source === "device" ? "From this device" : "Streaming from your Firebase Storage"}
          </span>
        )}
      </div>

      <div
        ref={scroller}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        className="relative min-h-0 flex-1 overflow-auto bg-zinc-200 dark:bg-zinc-800"
      >
        {!current && <p className="p-4 text-sm text-zinc-600 dark:text-zinc-400">Opening the book…</p>}
        {current?.error && <p className="p-4 text-sm text-rose-600">{current.error}</p>}
        {book && slot > 0 && (
          <div style={{ height: numPages * slot, width: pageWidth + 16 }} className="relative mx-auto">
            {visible.map((n) => (
              <PageCanvas
                key={n}
                doc={book.doc}
                pageNumber={n}
                width={pageWidth}
                height={pageHeight}
                top={(n - 1) * slot + GAP / 2}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** One page, drawn when it mounts (i.e. when it comes near the viewport) and dropped when it leaves. */
function PageCanvas({
  doc,
  pageNumber,
  width,
  height,
  top,
}: {
  doc: PDFDocumentProxy;
  pageNumber: number;
  width: number;
  height: number;
  top: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let task: RenderTask | null = null;
    let cancelled = false;
    // Wait a moment, so fast scrolling past a page doesn't render (and download) it.
    const timer = setTimeout(async () => {
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled || !canvas.current) return;
        const base = page.getViewport({ scale: 1 });
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: (width / base.width) * ratio });
        canvas.current.width = Math.floor(viewport.width);
        canvas.current.height = Math.floor(viewport.height);
        task = page.render({ canvas: canvas.current, viewport });
        await task.promise;
      } catch (err) {
        if (!cancelled && (err as { name?: string }).name !== "RenderingCancelledException") {
          console.warn(`Couldn't draw page ${pageNumber}:`, err);
          setFailed(true);
        }
      }
    }, 80);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      task?.cancel();
    };
  }, [doc, pageNumber, width]);

  return (
    <div
      className="absolute left-2 bg-white shadow-sm"
      style={{ top, width, height }}
      aria-label={`Page ${pageNumber}`}
      data-page={pageNumber}
    >
      <canvas ref={canvas} className="block h-full w-full" />
      {failed && <p className="absolute inset-0 p-4 text-sm text-rose-600">Couldn&apos;t draw page {pageNumber}.</p>}
    </div>
  );
}
