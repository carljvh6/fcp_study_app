"use client";

import { useEffect } from "react";
import { applyAppearance } from "@/lib/appearance";

/** Keeps the page in step with the device's light/dark setting (for "Same as device") and other tabs. */
export function AppearanceSync() {
  useEffect(() => {
    applyAppearance();
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onStorage = (e: StorageEvent) => {
      if (e.key === "appearance-settings") applyAppearance();
    };
    media.addEventListener("change", applyAppearance);
    window.addEventListener("storage", onStorage);
    return () => {
      media.removeEventListener("change", applyAppearance);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return null;
}
