"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** At most this often, also if something keeps it from getting the new version. */
const EVERY_MS = 10 * 60 * 1000;
const KEY = "fresh-version-reload";

/** Whether a reload would lose something: a dialog, typed text, or something playing. */
const inUse = () =>
  !!document.querySelector("dialog[open]") ||
  [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input[type=text], input:not([type]), textarea")].some((i) => i.value.trim() !== "") ||
  [...document.querySelectorAll<HTMLMediaElement>("audio, video")].some((m) => !m.paused);

/**
 * Ward Management and Life Admin stay open on a phone for days. When you come back to one and the app has
 * been updated, this reloads it: an old copy doesn't, for example, send the others their notifications.
 */
export function FreshVersion() {
  const path = usePathname();
  const applies = path === "/ward" || path === "/life";
  useEffect(() => {
    if (!applies) return;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        if (Date.now() - Number(sessionStorage.getItem(KEY)) < EVERY_MS) return;
        const res = await fetch("/api/version", { cache: "no-store" });
        const { version } = (await res.json()) as { version?: string };
        if (!res.ok || !version || version === process.env.NEXT_PUBLIC_APP_VERSION || inUse()) return;
        sessionStorage.setItem(KEY, String(Date.now()));
        window.location.reload();
      } catch {
        // No connection, or private browsing.
      }
    };
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [applies]);
  return null;
}
