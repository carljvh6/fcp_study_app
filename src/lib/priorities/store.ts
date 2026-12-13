import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  PRIORITIES,
  reviewKey,
  type ListPosition,
  type MoveDirection,
  type PriorityTopic,
  type PriorityTopicInput,
} from "./types";

/**
 * The review list is stored as JSON in data/priority-topics.json (git-ignored), so it stays on
 * this machine. The array order is the list order.
 */
export const STORE_PATH = path.join(process.cwd(), "data", "priority-topics.json");

type StoreFile = { version: 1; items: PriorityTopic[] };

export async function listPriorityTopics(): Promise<PriorityTopic[]> {
  try {
    const parsed = JSON.parse(await readFile(STORE_PATH, "utf-8")) as Partial<StoreFile>;
    return Array.isArray(parsed.items) ? parsed.items : [];
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
}

async function save(items: PriorityTopic[]) {
  await mkdir(path.dirname(STORE_PATH), { recursive: true });
  const file: StoreFile = { version: 1, items };
  // Write to a temp file and rename, so a crash mid-write can't corrupt the store.
  const tmp = `${STORE_PATH}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(file, null, 2) + "\n", "utf-8");
  await rename(tmp, STORE_PATH);
}

// Serialise writes so two quick edits can't overwrite each other.
let queue: Promise<unknown> = Promise.resolve();
function mutate<T>(fn: (items: PriorityTopic[]) => { items: PriorityTopic[]; result: T }): Promise<T> {
  const run = queue.then(async () => {
    const { items, result } = fn(await listPriorityTopics());
    await save(items);
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

export function cleanInput(input: PriorityTopicInput): PriorityTopicInput {
  const title = String(input.title ?? "").trim().slice(0, 200);
  if (!title) throw new Error("A title is required.");
  const priority = PRIORITIES.includes(input.priority) ? input.priority : "medium";
  const syllabusTopic = input.syllabusTopic ? String(input.syllabusTopic).slice(0, 200) : null;
  return { title, notes: String(input.notes ?? "").slice(0, 20_000), priority, syllabusTopic };
}

function place(items: PriorityTopic[], item: PriorityTopic, position: ListPosition) {
  return position === "top" ? [item, ...items] : [...items, item];
}

export function createPriorityTopic(input: PriorityTopicInput, position: ListPosition = "top") {
  const now = new Date().toISOString();
  const item: PriorityTopic = {
    id: randomUUID(),
    ...cleanInput(input),
    done: false,
    createdAt: now,
    updatedAt: now,
  };
  return mutate((items) => ({ items: place(items, item, position), result: item }));
}

/**
 * Add a syllabus entry to the review list. If it's already there, move it to the requested
 * end of the list (and mark it as not reviewed) instead of adding a duplicate.
 */
export function addSyllabusEntry(
  title: string,
  syllabusTopic: string,
  position: ListPosition,
): Promise<"added" | "moved"> {
  const key = reviewKey(title, syllabusTopic);
  return mutate((items) => {
    const existing = items.find((i) => reviewKey(i.title, i.syllabusTopic) === key);
    const now = new Date().toISOString();
    if (existing) {
      const rest = items.filter((i) => i !== existing);
      const moved = { ...existing, done: false, updatedAt: now };
      return { items: place(rest, moved, position), result: "moved" as const };
    }
    const item: PriorityTopic = {
      id: randomUUID(),
      ...cleanInput({ title, notes: "", priority: "medium", syllabusTopic }),
      done: false,
      createdAt: now,
      updatedAt: now,
    };
    return { items: place(items, item, position), result: "added" as const };
  });
}

export function updatePriorityTopic(
  id: string,
  patch: Partial<PriorityTopicInput> & { done?: boolean },
) {
  return mutate((items) => {
    const existing = items.find((i) => i.id === id);
    if (!existing) throw new Error("That topic no longer exists.");
    const fields = cleanInput({ ...existing, ...patch });
    const updated: PriorityTopic = {
      ...existing,
      ...fields,
      done: patch.done ?? existing.done,
      updatedAt: new Date().toISOString(),
    };
    return { items: items.map((i) => (i.id === id ? updated : i)), result: updated };
  });
}

export function movePriorityTopic(id: string, direction: MoveDirection) {
  return mutate((items) => {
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
  });
}

export function deletePriorityTopic(id: string) {
  return mutate((items) => ({ items: items.filter((i) => i.id !== id), result: undefined }));
}
