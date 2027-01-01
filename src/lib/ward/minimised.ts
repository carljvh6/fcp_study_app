"use client";

import { useState } from "react";
import type { ListId } from "./types";

const KEY = "ward-minimised";

/** The columns minimised on this device: of each, its list's id ("" for your own) and its key. */
function saved(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

/** Which columns of this list show only names, and a function to change that for some. */
export function useMinimised(list: ListId) {
  const [minimised, setMinimised] = useState(saved);
  const keyOf = (column: string) => `${list ?? ""}/${column}`;
  return {
    isMinimised: (column: string) => minimised.includes(keyOf(column)),
    minimise: (columns: string[], value: boolean) => {
      const keys = columns.map(keyOf);
      const others = saved().filter((k) => !keys.includes(k));
      // The latest ones: wards that are gone would pile up.
      const next = value ? [...others, ...keys].slice(-200) : others;
      setMinimised(next);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Private browsing: it just isn't remembered.
      }
    },
  };
}
