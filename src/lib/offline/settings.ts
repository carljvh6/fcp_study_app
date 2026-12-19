"use client";

import { useSyncExternalStore } from "react";

/**
 * Offline settings for this device (localStorage: each phone or computer decides for itself).
 *
 *   keepEverything: keep every resource on this device (books, search index, guideline PDFs,
 *                   your files, topic boxes and your saved data), and keep it up to date.
 *   playlistOnWifi: download every playlist episode automatically while on Wi-Fi.
 */
export type OfflineSettings = { keepEverything: boolean; playlistOnWifi: boolean };

const KEY = "offline-settings";
const DEFAULTS: OfflineSettings = { keepEverything: false, playlistOnWifi: true };
const CHANGED = "offline-settings-changed";

let cached: { raw: string | null; value: OfflineSettings } | null = null;

export function getOfflineSettings(): OfflineSettings {
  if (typeof localStorage === "undefined") return DEFAULTS;
  const raw = localStorage.getItem(KEY);
  if (cached && cached.raw === raw) return cached.value;
  let value = DEFAULTS;
  try {
    value = { ...DEFAULTS, ...(JSON.parse(raw ?? "{}") as Partial<OfflineSettings>) };
  } catch {}
  cached = { raw, value };
  return value;
}

export function setOfflineSettings(changes: Partial<OfflineSettings>) {
  localStorage.setItem(KEY, JSON.stringify({ ...getOfflineSettings(), ...changes }));
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useOfflineSettings(): OfflineSettings {
  return useSyncExternalStore(subscribe, getOfflineSettings, () => DEFAULTS);
}

type NetworkInformation = EventTarget & { type?: string; saveData?: boolean };
const connection = () => (typeof navigator === "undefined" ? undefined : (navigator as Navigator & { connection?: NetworkInformation }).connection);

/**
 * Whether this device is on Wi-Fi (or a cable), so big downloads won't use mobile data. Android
 * Chrome says which network it's on. Browsers that don't (iPhone, desktop) count as Wi-Fi only on a
 * computer, never on a phone or tablet.
 */
export function onWifi(): boolean {
  if (typeof navigator === "undefined" || !navigator.onLine) return false;
  const c = connection();
  if (c?.type && c.type !== "unknown") return c.type === "wifi" || c.type === "ethernet";
  if (c?.saveData) return false;
  return !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

/** Calls back when the network changes (online, offline, Wi-Fi ↔ mobile data). */
export function onNetworkChange(callback: () => void) {
  const c = connection();
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  c?.addEventListener?.("change", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
    c?.removeEventListener?.("change", callback);
  };
}
