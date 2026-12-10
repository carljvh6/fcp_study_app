"use client";

import { useEffect, useRef } from "react";

/** Height the frame never shrinks below, in px, so it stays usable on short windows. */
const MIN_HEIGHT = 320;
/** main's bottom padding (py-6), so the page ends at the bottom of the window. */
const BOTTOM_SPACE = 24;

/**
 * The PDF viewer, sized so the whole Textbooks page fits in the window, ending just above the
 * podcast player bar. A fixed CSS height left the bottom of the viewer under the player bar and
 * below the fold, and while the pointer is over the PDF the wheel scrolls the PDF, not the page,
 * so the bottom of the viewer was out of reach.
 */
export function PdfFrame({ src, title }: { src: string; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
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
  }, []);

  return (
    <iframe
      ref={ref}
      src={src}
      title={title}
      className="h-[calc(100dvh-16rem)] w-full rounded-lg border border-zinc-200 bg-white dark:border-zinc-800"
    />
  );
}
