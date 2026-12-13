"use server";

import { deleteUpload } from "@/lib/uploads/store";

// The app runs locally for one person, so this has no auth check.
export async function deleteUploadAction(id: number): Promise<{ ok: boolean }> {
  if (!Number.isInteger(id)) return { ok: false };
  await deleteUpload(id);
  return { ok: true };
}
