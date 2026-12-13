import type { HistoryInput } from "./types";

/**
 * Log something to your history from the browser. Fire and forget: a failure is only reported in
 * the console, it never gets in your way. Resolves to the row id, or null.
 */
export async function logHistoryEvent(input: HistoryInput): Promise<number | null> {
  try {
    const res = await fetch("/api/history", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      keepalive: true,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return ((await res.json()) as { id: number | null }).id;
  } catch (err) {
    console.warn("Couldn't save to history:", err);
    return null;
  }
}

/** Record how far into a podcast you got. Uses keepalive, so it also works as the page closes. */
export function updateListenPosition(id: number, positionSeconds: number) {
  void fetch("/api/history", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, positionSeconds }),
    keepalive: true,
  }).catch(() => {});
}
