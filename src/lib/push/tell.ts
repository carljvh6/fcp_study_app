"use client";

import { authFetch } from "@/lib/firebase/auth-fetch";
import type { PushEvent } from "./types";

/**
 * Tells the server what you did in a group or firm, so that it can send the others a push. A few
 * seconds after the last thing, so that a shopping list someone types in is one push, or
 * right away once you leave the app. Without a connection there's no push; the others still see it under 🔔.
 */
const WAIT_MS = 15_000;
const MAX_WAIT_MS = 60_000;

const items = new Map<string, Record<string, "added" | "changed">>();
const work = new Map<string, { patient: string; id: string }[]>();
let timer: ReturnType<typeof setTimeout> | undefined;
let since = 0;

function send(events: PushEvent[]) {
  // keepalive: also while the page is closing.
  authFetch("/api/push/send", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ events }) }).catch(
    (err: unknown) => console.warn("Couldn't send the notifications:", err),
  );
}

function flush() {
  clearTimeout(timer);
  since = 0;
  const events: PushEvent[] = [...[...items].map(([list, changed]) => ({ list, items: changed })), ...[...work].map(([firm, added]) => ({ firm, work: added }))];
  items.clear();
  work.clear();
  if (events.length > 0) send(events);
}

function soon() {
  if (document.visibilityState === "hidden") return flush();
  since ||= Date.now();
  clearTimeout(timer);
  timer = setTimeout(flush, Math.max(0, Math.min(WAIT_MS, since + MAX_WAIT_MS - Date.now())));
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
}

/** Something in a Life Admin group; nothing for your own list (null). */
export function tellItem(list: string | null, id: string, what: "added" | "changed") {
  if (!list) return;
  const before = items.get(list) ?? {};
  // What you just added is still new after a change to it.
  items.set(list, { ...before, [id]: before[id] === "added" ? "added" : what });
  soon();
}

/** Work you added in a firm; nothing for your own list (null). */
export function tellWork(firm: string | null, patient: string, ids: string[]) {
  if (!firm || ids.length === 0) return;
  work.set(firm, [...(work.get(firm) ?? []), ...ids.map((id) => ({ patient, id }))]);
  soon();
}

/** Someone you added to a group (by email) or a firm (by uid). */
export const tellPerson = (event: { list: string; person: string } | { firm: string; person: string }) => send([event]);
