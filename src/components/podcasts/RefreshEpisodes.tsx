"use client";

import { useState } from "react";
import { refreshEpisodes, type RefreshResult } from "@/lib/podcasts/new-episodes";

function summary({ added, failed }: RefreshResult) {
  const total = added.reduce((n, a) => n + a.count, 0);
  const found = total
    ? `Added ${total} new episode${total === 1 ? "" : "s"}: ${added.map((a) => `${a.name} (${a.count})`).join(", ")}.`
    : failed.length
      ? "No new episodes in the podcasts that answered."
      : "You're up to date: no new episodes.";
  return failed.length ? `${found} Couldn't reach ${failed.join(", ")}. Try again later.` : found;
}

/** The Refresh button: reads every podcast's feed and adds the episodes that came out since. */
export function RefreshEpisodes({ checkedAt }: { checkedAt: string | null }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const refresh = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await refreshEpisodes();
      setMessage({ text: summary(result), error: false });
    } catch (err) {
      const text = !navigator.onLine
        ? "You're offline. Connect to the internet to check for new episodes."
        : err instanceof Error
          ? err.message
          : "Couldn't check for new episodes. Try again.";
      setMessage({ text, error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <button
        type="button"
        onClick={refresh}
        disabled={busy}
        className="rounded-md bg-teal-600 px-3 py-2 font-medium text-white hover:bg-teal-700 disabled:opacity-50"
      >
        {busy ? "Checking the podcasts…" : "↻ Refresh episodes"}
      </button>
      {checkedAt && (
        <span className="text-xs text-zinc-500">
          Last checked {new Date(checkedAt).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" })}
        </span>
      )}
      <p role="status" className={`basis-full ${message?.error ? "text-red-600" : "text-zinc-600 dark:text-zinc-400"}`}>
        {message?.text}
      </p>
    </div>
  );
}
