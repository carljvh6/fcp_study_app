"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { logHistoryEvent } from "@/lib/history/client";

/** Height the frame never shrinks below, in px, so it stays usable on short windows. */
const MIN_HEIGHT = 320;
/** main's bottom padding (py-6), so the page ends at the bottom of the window. */
const BOTTOM_SPACE = 24;
/** Read mode is remembered, so opening another page or book (or a search result) stays in it. */
const READ_KEY = "textbook-read-mode";

/**
 * The PDF viewer, with a toolbar row above it (the book buttons, passed in as children) and a
 * Read mode button.
 *
 * Normally the frame is sized so the whole Textbooks page fits in the window, ending just above
 * the podcast player bar. (A fixed CSS height left the bottom of the viewer under the player bar,
 * out of reach, because the wheel scrolls the PDF rather than the page.)
 *
 * In read mode the same frame covers the whole window: no header, topics bar, search or player,
 * just the PDF. It's the same iframe element restyled, so the PDF doesn't reload and keeps its page.
 */
export function PdfFrame({
  src,
  title,
  history,
  children,
}: {
  src: string;
  title: string;
  /** Opening this book (at this page) goes into your history. */
  history?: { bookSlug: string; bookTitle: string; pdfPage: number | null; bookChapter: string | null; source: string };
  children?: ReactNode;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [reading, setReading] = useState(false);

  // The frame is keyed on its URL, so this runs once per book and page opened.
  const logged = useRef(false);
  useEffect(() => {
    if (!history || logged.current) return;
    logged.current = true;
    void logHistoryEvent({ kind: "textbook", ...history });
  }, [history]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off restore from localStorage
    if (localStorage.getItem(READ_KEY) === "1") setReading(true);
  }, []);

  const setRead = (value: boolean) => {
    setReading(value);
    localStorage.setItem(READ_KEY, value ? "1" : "0");
    if (!value && document.fullscreenElement) void document.exitFullscreen();
  };

  // Size the frame to the page, except in read mode, where CSS makes it fill the window.
  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    if (reading) {
      frame.style.height = "";
      return;
    }
    const fit = () => {
      const player = document.querySelector<HTMLElement>("[data-player-bar]");
      const playerHeight = player?.offsetHeight ?? 0;
      // Distance from the top of the page, so the result doesn't depend on how far it's scrolled.
      const top = frame.getBoundingClientRect().top + window.scrollY;
      const height = window.innerHeight - top - playerHeight - BOTTOM_SPACE;
      frame.style.height = `${Math.max(MIN_HEIGHT, Math.floor(height))}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    // The player bar appears, disappears and changes height (it wraps on narrow windows).
    const observer = new ResizeObserver(fit);
    observer.observe(document.body);
    return () => {
      window.removeEventListener("resize", fit);
      observer.disconnect();
    };
  }, [reading]);

  // In read mode: Esc leaves (when the page, not the PDF, has focus) and the page behind doesn't scroll.
  useEffect(() => {
    if (!reading) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.fullscreenElement) {
        setReading(false);
        localStorage.setItem(READ_KEY, "0");
      }
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = overflow;
    };
  }, [reading]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {children}
        <button
          type="button"
          onClick={() => setRead(true)}
          title="Show only the PDF, filling the window"
          className="rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700"
        >
          Read mode
        </button>
      </div>
      <iframe
        ref={ref}
        src={src}
        title={title}
        className={
          reading
            ? "fixed inset-0 z-[60] h-full w-full border-0 bg-white"
            : "h-[calc(100dvh-16rem)] w-full rounded-lg border border-zinc-200 bg-white dark:border-zinc-800"
        }
      />
      {reading && (
        // Bottom right, clear of the PDF viewer's own toolbar along the top. Faded until hovered.
        <div className="fixed bottom-4 right-4 z-[61] flex items-center gap-1 rounded-full bg-zinc-900/80 p-1 text-sm text-white opacity-50 shadow-lg backdrop-blur transition-opacity hover:opacity-100">
          <button
            type="button"
            onClick={toggleFullscreen}
            title="Full screen: hide the browser's own bars too"
            className="rounded-full px-3 py-1 hover:bg-white/15"
          >
            ⛶ Full screen
          </button>
          <button
            type="button"
            onClick={() => setRead(false)}
            title="Back to the Textbooks page (Esc)"
            className="rounded-full px-3 py-1 font-medium hover:bg-white/15"
          >
            ✕ Exit read mode
          </button>
        </div>
      )}
    </>
  );
}
