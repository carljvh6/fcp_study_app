"use client";

import { useSyncExternalStore } from "react";
import { today } from "./due";

/** Timers stand still while a device sleeps, so look again when the app comes back too. */
function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, 30_000);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onChange);
  };
}

/** Today, also once a new day starts while the app stays open. */
export const useToday = () => useSyncExternalStore(subscribe, today, today);
