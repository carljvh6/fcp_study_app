"use client";

import { StoredPicture } from "@/components/StoredPicture";
import { stickerPath } from "@/lib/ward/sticker";
import type { ListId } from "@/lib/ward/types";

/** A patient's saved sticker picture. */
export function StickerImage({ list, patientId, className }: { list: ListId; patientId: string; className?: string }) {
  return <StoredPicture path={stickerPath(list, patientId)} alt="Patient sticker" className={className} />;
}
