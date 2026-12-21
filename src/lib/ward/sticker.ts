"use client";

import { Bytes, doc, getDoc, type WriteBatch } from "firebase/firestore";
import { getDb, userDoc } from "@/lib/firebase/firestore";
import type { ListId } from "./types";

/**
 * Where the pictures of patient stickers are kept. They're saved in Firestore (which is in
 * Johannesburg), as users/{uid}/wardStickers/{patientId} or firms/{firmId}/stickers/{patientId}, and not in the Storage bucket, which is
 * in the US. That also makes them work offline. To move them, change only this file.
 */

const stickerDoc = (list: ListId, patientId: string) =>
  list ? doc(getDb(), "firms", list, "stickers", patientId) : userDoc("wardStickers", patientId);

/** A Firestore document holds at most 1 MiB. */
const MAX_BYTES = 700 * 1024;

/** The picture as a smaller JPEG that still reads clearly. Redrawing it also drops the photo's location. */
export async function shrinkSticker(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error("This browser can't read that picture. Try a JPEG or PNG.");
  });
  try {
    for (const [side, quality] of [[1600, 0.8], [1280, 0.7], [1000, 0.6]]) {
      const scale = Math.min(1, side / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      if (!context) break;
      // JPEG has no transparency: without this, clear areas of a PNG turn black.
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= MAX_BYTES) return blob;
    }
  } finally {
    image.close();
  }
  throw new Error("Couldn't make that picture small enough to save.");
}

export async function putSticker(batch: WriteBatch, list: ListId, patientId: string, picture: Blob) {
  batch.set(stickerDoc(list, patientId), { image: Bytes.fromUint8Array(new Uint8Array(await picture.arrayBuffer())) });
}

export const removeSticker = (batch: WriteBatch, list: ListId, patientId: string) => batch.delete(stickerDoc(list, patientId));

export async function loadSticker(list: ListId, patientId: string): Promise<Blob> {
  const image = (await getDoc(stickerDoc(list, patientId))).data()?.image as Bytes | undefined;
  if (!image) throw new Error("The sticker picture isn't there.");
  return new Blob([new Uint8Array(image.toUint8Array())], { type: "image/jpeg" });
}
