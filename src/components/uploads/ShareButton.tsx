"use client";

import { useRef, useState } from "react";
import { shareFile, shareLink, type ShareOutcome } from "@/lib/share/client";

type Props = {
  title: string;
  /** Loads the file to share (once; it's kept for a second tap). */
  getFile?: () => Promise<File>;
  /** Shared when there's no file. */
  url?: string | null;
  /** Ask first: the item is marked as having patient details. */
  pii?: boolean;
  className?: string;
};

const NOTE: Partial<Record<ShareOutcome, string>> = {
  downloaded: "This browser can't share files, so it was downloaded instead.",
  copied: "Link copied.",
};

/** Send a picture, PDF or link out of the app with the phone's share sheet. */
export function ShareButton({ title, getFile, url, pii, className }: Props) {
  const file = useRef<File | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready">("idle");
  const [note, setNote] = useState<string | null>(null);

  if (!getFile && !url) return null;

  const share = async () => {
    setNote(null);
    if (pii && state !== "ready" && !confirm(`“${title}” is marked as containing patient details (PII). Share it outside the app anyway?`)) return;
    try {
      let outcome: ShareOutcome;
      if (getFile) {
        if (!file.current) {
          setState("loading");
          file.current = await getFile();
        }
        outcome = await shareFile(file.current, title);
      } else {
        outcome = await shareLink(url!, title);
      }
      if (outcome === "needs-tap") {
        // Loading took long enough that the browser no longer counts the tap: the file is ready now.
        setState("ready");
        return;
      }
      setState("idle");
      setNote(NOTE[outcome] ?? null);
    } catch (err) {
      setState("idle");
      setNote(`Couldn't share it: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void share()}
        disabled={state === "loading"}
        title="Share to another app"
        className={
          className ??
          `font-medium hover:underline disabled:opacity-60 ${state === "ready" ? "text-white bg-teal-600 rounded px-1.5 py-0.5 no-underline" : "text-teal-700 dark:text-teal-300"}`
        }
      >
        {state === "loading" ? "Loading…" : state === "ready" ? "Tap to share" : "↗ Share"}
      </button>
      {note && <span className="basis-full text-xs text-zinc-500">{note}</span>}
    </>
  );
}
