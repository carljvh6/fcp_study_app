"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

/** Which list is shown in Ward Management (a firm's id) and Life Admin ("all", "me" or a group's id), remembered on this device. */
export type ListKey = "ward-list" | "life-shown";

const listeners = new Set<() => void>();
/** For private browsing, where nothing can be saved. */
const unsaved = new Map<ListKey, string>();

function read(key: ListKey) {
  try {
    return unsaved.get(key) ?? localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function showList(key: ListKey, value: string) {
  try {
    localStorage.setItem(key, value);
    unsaved.delete(key);
  } catch {
    unsaved.set(key, value);
  }
  listeners.forEach((changed) => changed());
}

const subscribe = (changed: () => void) => {
  listeners.add(changed);
  return () => void listeners.delete(changed);
};

/** The list to show (null: never chosen), and a function to choose another. Changes along when a notification opens one. */
export function useShownList(key: ListKey) {
  const value = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  // Opened from a push (public/sw.js): /life?show=<id>.
  useEffect(() => {
    const url = new URL(window.location.href);
    const show = url.searchParams.get("show");
    if (!show) return;
    showList(key, show);
    url.searchParams.delete("show");
    window.history.replaceState(window.history.state, "", url);
  }, [key]);
  return [value, useCallback((next: string) => showList(key, next), [key])] as const;
}
