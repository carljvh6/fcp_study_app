"use client";

import type { Unsubscribe } from "firebase/firestore";
import { useEffect, useState } from "react";

export type Live<T> = { data: T | null; error: string | null };

/**
 * Subscribe to live Firestore data while mounted. subscribe gets a callback for new values and one
 * for errors, and returns the unsubscribe function. Re-subscribes when deps change.
 */
export function useLive<T>(
  subscribe: (next: (value: T) => void, fail: (error: Error) => void) => Unsubscribe,
  deps: readonly unknown[],
): Live<T> {
  const [state, setState] = useState<Live<T> & { key: string }>({ data: null, error: null, key: "" });
  const key = JSON.stringify(deps);
  useEffect(() => {
    return subscribe(
      (value) => setState({ data: value, error: null, key }),
      (err) => {
        console.warn("Firestore:", err);
        setState({ data: null, error: err.message, key });
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps are the caller's
  }, [key]);
  // Don't show the previous subscription's data while the new one loads.
  return state.key === key ? { data: state.data, error: state.error } : { data: null, error: null };
}

/** Runs async changes one after another, so two quick edits to the same document can't race. */
export function serialQueue() {
  let queue: Promise<unknown> = Promise.resolve();
  return <T,>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn);
    queue = run.catch(() => undefined);
    return run;
  };
}
