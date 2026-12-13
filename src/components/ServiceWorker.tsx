"use client";

import { useEffect } from "react";

/**
 * Registers public/sw.js, which lets the installed app open offline. Production only: in
 * `npm run dev` a service worker would keep serving stale dev builds.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((err: unknown) => {
      console.warn("Service worker registration failed:", err);
    });
  }, []);
  return null;
}
