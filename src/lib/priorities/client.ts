"use client";

import { getDoc, onSnapshot, setDoc } from "firebase/firestore";
import { userDoc } from "@/lib/firebase/firestore";
import { serialQueue, useLive } from "@/lib/firebase/useLive";
import {
  PRIORITIES,
  reviewKey,
  type ActionResult,
  type ListPosition,
  type MoveDirection,
  type PriorityTopic,
  type PriorityTopicInput,
} from "./types";

/**
 * Your review list is one Firestore document, users/{uid}/state/priorities:
 * { items: PriorityTopic[], updatedAt }. The array order is the list order.
 */
const ref = () => userDoc("state", "priorities");

const itemsOf = (data: Record<string, unknown> | undefined) =>
  Array.isArray(data?.items) ? (data.items as PriorityTopic[]) : [];

/** The review list, kept up to date. */
export function usePriorityTopics() {
  return useLive<PriorityTopic[]>((next, fail) => onSnapshot(ref(), (snap) => next(itemsOf(snap.data())), fail), []);
}

const queue = serialQueue();

/**
 * Change the list: read it (the offline cache includes your own unsent changes), apply fn, write it
 * back. Changes run one at a time so quick edits can't overwrite each other. The write isn't awaited:
 * offline it only completes once you're back online, and the cache shows it straight away.
 */
function mutate<T>(fn: (items: PriorityTopic[]) => { items: PriorityTopic[]; result: T }): Promise<T> {
  return queue(async () => {
    const { items, result } = fn(itemsOf((await getDoc(ref())).data()));
    setDoc(ref(), { items, updatedAt: new Date().toISOString() }).catch((err) =>
      console.warn("Couldn't save your review list:", err),
    );
    return result;
  });
}

async function run(fn: () => Promise<string | void>): Promise<ActionResult> {
  try {
    const message = await fn();
    return { ok: true, message: message || undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Something went wrong." };
  }
}

function cleanInput(input: PriorityTopicInput): PriorityTopicInput {
  const title = String(input.title ?? "").trim().slice(0, 200);
  if (!title) throw new Error("A title is required.");
  const priority = PRIORITIES.includes(input.priority) ? input.priority : "medium";
  const syllabusTopic = input.syllabusTopic ? String(input.syllabusTopic).slice(0, 200) : null;
  return { title, notes: String(input.notes ?? "").slice(0, 20_000), priority, syllabusTopic };
}

const place = (items: PriorityTopic[], item: PriorityTopic, position: ListPosition) =>
  position === "top" ? [item, ...items] : [...items, item];

function newItem(input: PriorityTopicInput): PriorityTopic {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), ...cleanInput(input), done: false, createdAt: now, updatedAt: now };
}

export function createPriorityTopic(input: PriorityTopicInput, position: ListPosition = "top") {
  return run(async () => {
    const item = newItem(input);
    await mutate((items) => ({ items: place(items, item, position === "bottom" ? "bottom" : "top"), result: undefined }));
  });
}

/**
 * Add a syllabus entry to the review list. If it's already there, move it to the requested end of
 * the list (and mark it as not reviewed) instead of adding a duplicate.
 */
export function addSyllabusEntry(title: string, syllabusTopic: string, position: ListPosition) {
  return run(async () => {
    const pos = position === "top" ? "top" : "bottom";
    const key = reviewKey(title, syllabusTopic);
    const outcome = await mutate((items) => {
      const existing = items.find((i) => reviewKey(i.title, i.syllabusTopic) === key);
      if (existing) {
        const moved = { ...existing, done: false, updatedAt: new Date().toISOString() };
        return { items: place(items.filter((i) => i !== existing), moved, pos), result: "moved" as const };
      }
      const item = newItem({ title, notes: "", priority: "medium", syllabusTopic });
      return { items: place(items, item, pos), result: "added" as const };
    });
    return outcome === "added"
      ? `Added “${title}” to the ${pos} of your review list.`
      : `“${title}” was already on your list. Moved it to the ${pos}.`;
  });
}

function update(id: string, patch: Partial<PriorityTopicInput> & { done?: boolean }) {
  return mutate((items) => {
    const existing = items.find((i) => i.id === id);
    if (!existing) throw new Error("That topic no longer exists.");
    const updated: PriorityTopic = {
      ...existing,
      ...cleanInput({ ...existing, ...patch }),
      done: patch.done ?? existing.done,
      updatedAt: new Date().toISOString(),
    };
    return { items: items.map((i) => (i.id === id ? updated : i)), result: undefined };
  });
}

export function updatePriorityTopic(id: string, input: PriorityTopicInput) {
  return run(() => update(id, input));
}

export function setPriorityTopicDone(id: string, done: boolean) {
  return run(() => update(id, { done }));
}

export function movePriorityTopic(id: string, direction: MoveDirection) {
  return run(() =>
    mutate((items) => {
      if (!["top", "bottom", "up", "down"].includes(direction)) throw new Error("Unknown move.");
      const from = items.findIndex((i) => i.id === id);
      if (from === -1) throw new Error("That topic no longer exists.");
      const next = [...items];
      const [item] = next.splice(from, 1);
      const to =
        direction === "top"
          ? 0
          : direction === "bottom"
            ? next.length
            : Math.max(0, Math.min(next.length, from + (direction === "up" ? -1 : 1)));
      next.splice(to, 0, item);
      return { items: next, result: undefined };
    }),
  );
}

export function deletePriorityTopic(id: string) {
  return run(() => mutate((items) => ({ items: items.filter((i) => i.id !== id), result: undefined })));
}
