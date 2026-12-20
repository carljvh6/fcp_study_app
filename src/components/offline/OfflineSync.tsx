"use client";

import { useEffect, useRef, useState } from "react";
import { useCanReadBooks, useIsVisitor } from "@/components/auth/AuthGate";
import { usePlayer } from "@/components/podcasts/PlayerProvider";
import { downloadEpisode, removeEpisode, savedEpisodes } from "@/lib/offline/podcasts";
import { onNetworkChange, onWifi, useOfflineSettings } from "@/lib/offline/settings";
import { lastSync, syncEverything } from "@/lib/offline/sync";

/** Re-check "keep everything" this often (only on Wi-Fi), for new files, guidelines and data. */
const RESYNC_MS = 12 * 60 * 60 * 1000;
const RETRY_MS = 60 * 60 * 1000;

/**
 * Runs in the background on every page (root layout, inside the player):
 *  - "Download on Wi-Fi" for the playlist: while on Wi-Fi, downloads every playlist episode that
 *    isn't on the device yet, one at a time; removes episodes it downloaded once they leave the
 *    playlist.
 *  - "Keep everything on this device": on Wi-Fi, at most every 12 hours, downloads what's new.
 */
export function OfflineSync() {
  const settings = useOfflineSettings();
  const canReadBooks = useCanReadBooks();
  // Visitors have no Offline settings, so nothing downloads by itself for them.
  const visitor = useIsVisitor();
  const { playlist, playlistReady } = usePlayer();
  const [network, setNetwork] = useState(0);
  const busy = useRef(false);
  const lastAttempt = useRef(0);
  /** Episodes whose download failed this session: not retried until the network changes. */
  const failed = useRef(new Set<string>());

  useEffect(
    () =>
      onNetworkChange(() => {
        failed.current.clear();
        setNetwork((n) => n + 1);
      }),
    [],
  );

  // Playlist episodes.
  useEffect(() => {
    if (!playlistReady) return;
    const inList = new Set(playlist.map((p) => p.id));
    // Downloaded for the playlist and no longer in it (finished or removed): delete.
    for (const [id, saved] of Object.entries(savedEpisodes())) {
      if (saved.auto && !inList.has(id)) void removeEpisode(id);
    }
    if (visitor || !settings.playlistOnWifi || busy.current || !onWifi()) return;
    const missing = playlist.filter((p) => !savedEpisodes()[p.id] && !failed.current.has(p.id));
    if (!missing.length) return;
    busy.current = true;
    (async () => {
      for (const episode of missing) {
        if (!onWifi()) break;
        await downloadEpisode(episode, { auto: true }).catch((err: unknown) => {
          failed.current.add(episode.id);
          console.warn("Couldn't download", episode.title, err);
        });
      }
    })().finally(() => {
      busy.current = false;
      // Look again, for episodes added to the playlist meanwhile.
      setNetwork((n) => n + 1);
    });
  }, [visitor, playlist, playlistReady, settings.playlistOnWifi, network]);

  // Everything else.
  useEffect(() => {
    if (visitor || !settings.keepEverything || !onWifi()) return;
    const last = lastSync();
    if (last && Date.now() - Date.parse(last) < RESYNC_MS) return;
    // After a run that didn't finish (offline, a failed download), wait an hour before the next.
    if (Date.now() - lastAttempt.current < RETRY_MS) return;
    // Give the page a moment to load first.
    const timer = setTimeout(() => {
      lastAttempt.current = Date.now();
      void syncEverything({ canReadBooks });
    }, 5000);
    return () => clearTimeout(timer);
  }, [visitor, settings.keepEverything, canReadBooks, network]);

  return null;
}
