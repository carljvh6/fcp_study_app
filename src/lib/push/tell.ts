"use client";

import { waitForPendingWrites } from "firebase/firestore";
import { authFetch } from "@/lib/firebase/auth-fetch";
import { currentUid, getDb } from "@/lib/firebase/firestore";
import type { PushEvent, WorkDone } from "./types";

/**
 * Tells the server what you did in a group or firm, so that it can send the others a push: a few
 * seconds after the last thing, so that a shopping list someone types in is one push, or right
 * away once you leave the app. Phones can stop the app at any moment, so what's still to be told is kept on this
 * device until the server has it, and otherwise goes when the app is next opened or back online.
 */
const WAIT_MS = 8_000;
const MAX_WAIT_MS = 40_000;
/** Older than this, it's no news any more. */
const KEEP_MS = 24 * 60 * 60 * 1000;
const KEY = "push-to-tell";

type ToTell = { id: string; uid: string; at: number; event: PushEvent };

/** Also here, for private browsing, where nothing can be saved. */
let toTell: ToTell[] = [];
/** The ones the database has: the server looks there. */
const saved = new Set<string>();
const sending = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;
let since = 0;

function stored(): ToTell[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}
/** Other tabs have theirs in there too. */
function store(change: (all: ToTell[]) => ToTell[]) {
  toTell = change(toTell);
  try {
    localStorage.setItem(KEY, JSON.stringify(change(stored()).slice(-300)));
  } catch {
    // Private browsing.
  }
}

/** What was done in the same list or firm, together. */
function merge(all: ToTell[]): PushEvent[] {
  const items = new Map<string, Record<string, "added" | "changed">>();
  const work = new Map<string, WorkDone[]>();
  const people: PushEvent[] = [];
  for (const { event } of all) {
    if ("items" in event) {
      const known = items.get(event.list) ?? {};
      items.set(event.list, known);
      // What you just added is still new after a change to it.
      for (const [id, what] of Object.entries(event.items)) known[id] = known[id] === "added" ? "added" : what;
    } else if ("work" in event) work.set(event.firm, [...(work.get(event.firm) ?? []), ...event.work]);
    else people.push(event);
  }
  return [...people, ...[...items].map(([list, i]) => ({ list, items: i })), ...[...work].map(([firm, w]) => ({ firm, work: w }))];
}

async function flush() {
  clearTimeout(timer);
  since = 0;
  let uid: string;
  try {
    uid = currentUid();
  } catch {
    return;
  }
  const now = toTell.filter((t) => t.uid === uid && saved.has(t.id) && !sending.has(t.id));
  if (now.length === 0) return;
  now.forEach((t) => sending.add(t.id));
  try {
    const res = await authFetch("/api/push/send", {
      method: "POST",
      // Also while the page is closing.
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ events: merge(now).slice(0, 20) }),
    });
    // 400: it never will.
    if (!res.ok && res.status !== 400) throw new Error(`The server answered ${res.status}.`);
    const told = new Set(now.map((t) => t.id));
    store((all) => all.filter((t) => !told.has(t.id)));
  } catch (err) {
    console.warn("Couldn't send the notifications yet:", err);
  } finally {
    now.forEach((t) => sending.delete(t.id));
  }
}

function soon() {
  if (document.visibilityState === "hidden") return void flush();
  since ||= Date.now();
  clearTimeout(timer);
  timer = setTimeout(() => void flush(), Math.max(0, Math.min(WAIT_MS, since + MAX_WAIT_MS - Date.now())));
}

/** Call it when making the change, and what it returns once the database has it. */
function tell(event: PushEvent): () => void {
  const one: ToTell = { id: crypto.randomUUID(), uid: currentUid(), at: Date.now(), event };
  store((all) => [...all, one]);
  return () => {
    saved.add(one.id);
    soon();
  };
}
const nothing = () => {};

/** Something in a Life Admin group; nothing for your own list (null). */
export const tellItem = (list: string | null, id: string, what: "added" | "changed") => (list ? tell({ list, items: { [id]: what } }) : nothing);

/** Work you added in a firm; nothing for your own list (null). */
export const tellWork = (firm: string | null, patient: string, ids: string[]) => (firm && ids.length > 0 ? tell({ firm, work: ids.map((id) => ({ patient, id })) }) : nothing);

/** Work you ticked off in a firm (or FOLLOW_UP); nothing for your own list (null). */
export const tellDone = (firm: string | null, patient: string, id: string) => (firm ? tell({ firm, work: [{ patient, id, done: true }] }) : nothing);

/** Someone you added to a group (by email) or a firm (by uid). */
export const tellPerson = (event: { list: string; person: string } | { firm: string; person: string }) => tell(event);

/** While you're signed in: sends what an earlier visit couldn't, and what's left when you leave, return or get a connection. */
export function keepTelling() {
  const go = () => void flush();
  document.addEventListener("visibilitychange", go);
  window.addEventListener("pagehide", go);
  window.addEventListener("online", go);
  const before = Date.now();
  // Changes made without a connection are only saved now.
  void waitForPendingWrites(getDb())
    .then(() => {
      const known = new Set(toTell.map((t) => t.id));
      // Not what another tab is still busy with.
      const left = stored().filter((t) => !known.has(t.id) && t.at < before - MAX_WAIT_MS && t.at > before - KEEP_MS);
      left.forEach((t) => saved.add(t.id));
      toTell = [...toTell, ...left];
      store((all) => all.filter((t) => t.at > before - KEEP_MS));
      return flush();
    })
    // Signed out meanwhile.
    .catch(() => undefined);
  return () => {
    document.removeEventListener("visibilitychange", go);
    window.removeEventListener("pagehide", go);
    window.removeEventListener("online", go);
  };
}
