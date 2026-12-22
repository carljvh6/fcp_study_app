"use client";

import { useEffect, useState } from "react";

/** A patient's folder number with a button to copy it, then `more` (such as their ward). */
export function FolderNumber({ number, more }: { number: string; more?: string | false }) {
  const [result, setResult] = useState<"Copied" | "Couldn't copy" | null>(null);
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), 2000);
    return () => clearTimeout(timer);
  }, [result]);
  if (!number) return more ? <p className="break-words text-sm text-zinc-500 dark:text-zinc-400">{more}</p> : null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(number);
      setResult("Copied");
    } catch {
      setResult("Couldn't copy");
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-x-2 text-sm text-zinc-500 dark:text-zinc-400">
      <span className="min-w-0 break-words tabular-nums">{number}</span>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={`Copy folder number ${number}`}
        className="rounded-md bg-zinc-100 px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
      >
        <span aria-live="polite">{result === "Copied" ? "✓ Copied" : (result ?? "📋 Copy")}</span>
      </button>
      {more && <span className="min-w-0 break-words">{more}</span>}
    </div>
  );
}
