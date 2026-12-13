"use server";

import { clearHistory, deleteHistoryEvent } from "@/lib/history/store";

// The app runs locally for one person, so these actions have no auth check.

export async function deleteHistoryAction(id: number): Promise<{ ok: boolean }> {
  if (!Number.isInteger(id)) return { ok: false };
  deleteHistoryEvent(id);
  return { ok: true };
}

export async function clearHistoryAction(): Promise<{ ok: boolean }> {
  clearHistory();
  return { ok: true };
}
