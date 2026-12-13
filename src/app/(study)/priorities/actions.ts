"use server";

import { refresh } from "next/cache";
import {
  addSyllabusEntry,
  createPriorityTopic,
  deletePriorityTopic,
  movePriorityTopic,
  updatePriorityTopic,
} from "@/lib/priorities/store";
import type { ListPosition, MoveDirection, PriorityTopicInput } from "@/lib/priorities/types";

// The app runs locally for one person, so these actions have no auth check.
// Add one before deploying the app anywhere other people can reach it.

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

async function run(fn: () => Promise<string | void>): Promise<ActionResult> {
  try {
    const message = await fn();
    refresh();
    return { ok: true, message: message || undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Something went wrong." };
  }
}

const isPosition = (p: unknown): p is ListPosition => p === "top" || p === "bottom";

export async function createPriorityTopicAction(input: PriorityTopicInput, position: ListPosition) {
  return run(async () => {
    await createPriorityTopic(input, isPosition(position) ? position : "top");
  });
}

export async function addSyllabusEntryAction(
  title: string,
  syllabusTopic: string,
  position: ListPosition,
) {
  return run(async () => {
    const pos = isPosition(position) ? position : "bottom";
    const outcome = await addSyllabusEntry(title, syllabusTopic, pos);
    return outcome === "added"
      ? `Added “${title}” to the ${pos} of your review list.`
      : `“${title}” was already on your list. Moved it to the ${pos}.`;
  });
}

export async function updatePriorityTopicAction(id: string, input: PriorityTopicInput) {
  return run(async () => {
    await updatePriorityTopic(id, input);
  });
}

export async function setPriorityTopicDoneAction(id: string, done: boolean) {
  return run(async () => {
    await updatePriorityTopic(id, { done });
  });
}

export async function movePriorityTopicAction(id: string, direction: MoveDirection) {
  return run(async () => {
    if (!["top", "bottom", "up", "down"].includes(direction)) throw new Error("Unknown move.");
    await movePriorityTopic(id, direction);
  });
}

export async function deletePriorityTopicAction(id: string) {
  return run(async () => {
    await deletePriorityTopic(id);
  });
}
