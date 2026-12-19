"use client";

import { useEffect, useState } from "react";
import { useCanReadBooks } from "@/components/auth/AuthGate";
import { EpisodeDownloadButton } from "@/components/podcasts/EpisodeDownloadButton";
import { formatSize } from "@/components/textbooks/OfflineBook";
import { removeAllEpisodes, useOfflineEpisodes } from "@/lib/offline/podcasts";
import { onNetworkChange, onWifi, setOfflineSettings, useOfflineSettings } from "@/lib/offline/settings";
import { removeEverything, STEPS, stopSync, syncEverything, useOfflineSync } from "@/lib/offline/sync";

const card = "rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";
const button =
  "rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800";

function Toggle({ checked, onChange, label, children }: { checked: boolean; onChange: (v: boolean) => void; label: string; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-teal-600" />
      <span>
        <span className="font-medium">{label}</span>
        <span className="mt-0.5 block text-sm text-zinc-600 dark:text-zinc-400">{children}</span>
      </span>
    </label>
  );
}

function useStorageEstimate(deps: unknown[]) {
  const [estimate, setEstimate] = useState<{ usage: number; quota: number; persisted: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const e = await navigator.storage?.estimate?.();
      const persisted = (await navigator.storage?.persisted?.().catch(() => false)) ?? false;
      if (live && e?.usage !== undefined && e.quota) setEstimate({ usage: e.usage, quota: e.quota, persisted });
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh when the caller's deps change
  }, deps);
  return estimate;
}

const STATUS_ICON = { waiting: "○", running: "✱", done: "✓", skipped: "–", error: "⚠" } as const;

/** The Offline tab: the "keep everything on this device" setting, podcast downloads, and storage used. */
export function OfflinePanel() {
  const settings = useOfflineSettings();
  const canReadBooks = useCanReadBooks();
  const sync = useOfflineSync();
  const { saved, downloading } = useOfflineEpisodes();
  const [wifi, setWifi] = useState(true);
  const episodes = Object.values(saved).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const episodeBytes = episodes.reduce((n, e) => n + e.size, 0);
  const estimate = useStorageEstimate([sync.running, episodes.length, downloading]);

  useEffect(() => {
    const check = () => setWifi(onWifi());
    check();
    return onNetworkChange(check);
  }, []);

  const start = () => void syncEverything({ canReadBooks });
  const keepEverything = (on: boolean) => {
    setOfflineSettings({ keepEverything: on });
    if (on && onWifi()) start();
  };

  return (
    <div className="space-y-6">
      <section className={`${card} space-y-4`}>
        <Toggle checked={settings.keepEverything} onChange={keepEverything} label="Keep everything on this device">
          Downloads all your resources so the app works without a connection: every tab, your review list, reviews,
          history and inbox, the topic boxes, your files, photos and voice notes
          {canReadBooks ? ", the treatment guideline PDFs, the textbook search index and both textbooks" : ""}. It then
          keeps them up to date on Wi‑Fi (new things you add are downloaded too).
          {canReadBooks && " The textbooks are big: the first download is best done on Wi‑Fi."}
        </Toggle>

        {settings.keepEverything && (
          <div className="space-y-3 border-t border-zinc-100 pt-3 dark:border-zinc-800">
            <ul className="space-y-1 text-sm">
              {STEPS.filter((s) => canReadBooks || !s.books).map((s) => {
                const st = sync.steps[s.id];
                return (
                  <li key={s.id} className="flex gap-2">
                    <span className={`w-4 text-center ${st?.status === "error" ? "text-rose-600" : st?.status === "done" ? "text-teal-600" : "text-zinc-400"}`}>
                      {st ? STATUS_ICON[st.status] : "○"}
                    </span>
                    <span className="flex-1">
                      {s.label}
                      {st?.detail && (
                        <span className={`ml-2 text-xs ${st.status === "error" ? "text-rose-600" : "text-zinc-500"}`}>{st.detail}</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              {sync.running ? (
                <button type="button" onClick={stopSync} className={button}>
                  Stop
                </button>
              ) : (
                <button type="button" onClick={start} className={button}>
                  ⤓ {sync.lastSync ? "Check for new downloads now" : "Download everything now"}
                </button>
              )}
              <span className="text-zinc-500">
                {sync.running
                  ? "Downloading… you can use the app meanwhile, but keep this tab open."
                  : sync.error ??
                    (sync.lastSync
                      ? `Up to date as of ${new Date(sync.lastSync).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" })}.`
                      : !wifi
                        ? "Not on Wi‑Fi: it starts by itself once you are, or press the button to use mobile data."
                        : "")}
              </span>
            </div>
          </div>
        )}
      </section>

      <section className={`${card} space-y-4`}>
        <Toggle checked={settings.playlistOnWifi} onChange={(on) => setOfflineSettings({ playlistOnWifi: on })} label="Download playlist episodes on Wi‑Fi">
          Every episode in your playlist is downloaded to this device while it&apos;s on Wi‑Fi, so it plays offline and
          without mobile data. Once an episode leaves the playlist (finished or removed) its download is deleted again.
          Episodes you download yourself with ⤓ Download stay until you remove them.
        </Toggle>
        <div className="border-t border-zinc-100 pt-3 dark:border-zinc-800">
          <div className="mb-2 flex items-center gap-3">
            <h2 className="flex-1 text-sm font-semibold">
              Downloaded episodes{" "}
              <span className="font-normal text-zinc-500">
                ({episodes.length}
                {episodes.length ? `, ${formatSize(episodeBytes)}` : ""})
              </span>
            </h2>
            {episodes.length > 0 && (
              <button
                type="button"
                onClick={() => confirm("Delete every downloaded episode from this device?") && void removeAllEpisodes()}
                className="text-xs text-zinc-500 hover:text-rose-600 hover:underline"
              >
                Remove all
              </button>
            )}
          </div>
          {episodes.length === 0 ? (
            <p className="text-sm text-zinc-500">None yet. Use ⤓ Download next to any episode, or add episodes to your playlist.</p>
          ) : (
            <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
              {episodes.map((e) => (
                <li key={e.episode.id} className="py-1.5">
                  <p className="truncate font-medium" title={e.episode.title}>
                    {e.episode.title}
                  </p>
                  <p className="text-xs text-zinc-500">
                    {e.episode.showName} · {e.auto ? "for the playlist" : "downloaded by you"} · <EpisodeDownloadButton episode={e.episode} />
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className={`${card} space-y-2 text-sm`}>
        <h2 className="font-semibold">Space on this device</h2>
        {estimate ? (
          <p className="text-zinc-600 dark:text-zinc-400">
            The app uses {formatSize(estimate.usage)} of the {formatSize(estimate.quota)} this browser allows it.
            {estimate.persisted
              ? " The browser has agreed to keep it, even when space runs low."
              : " The browser may clear it if the phone runs low on space; installing the app (Add to Home screen) makes that less likely."}
          </p>
        ) : (
          <p className="text-zinc-500">This browser doesn&apos;t say how much space the app uses.</p>
        )}
        <button
          type="button"
          onClick={() => {
            if (!confirm("Delete everything downloaded to this device (textbooks, search index, PDFs, files, episodes)? Your data in the cloud isn't touched.")) return;
            setOfflineSettings({ keepEverything: false });
            void removeEverything();
          }}
          className="text-xs text-zinc-500 hover:text-rose-600 hover:underline"
        >
          Remove all downloads from this device
        </button>
      </section>
    </div>
  );
}
