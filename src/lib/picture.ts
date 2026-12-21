"use client";

import { Bytes, doc, getDoc, getDocFromCache, waitForPendingWrites, type DocumentReference, type WriteBatch } from "firebase/firestore";
import { getDb } from "@/lib/firebase/firestore";

/**
 * Small pictures kept inside Firestore documents ({ image: JPEG bytes }) rather than in Storage: they
 * stay in Firestore's region and work offline.
 */

/** A Firestore document holds at most 1 MiB. */
const MAX_BYTES = 700 * 1024;

/** The picture as a smaller JPEG that still reads clearly. Redrawing it also drops the photo's location. */
export async function shrinkPicture(file: Blob): Promise<Blob> {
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

export async function putPicture(batch: WriteBatch, ref: DocumentReference, picture: Blob) {
  batch.set(ref, { image: Bytes.fromUint8Array(new Uint8Array(await picture.arrayBuffer())) });
}

/** The picture in the document at this path. */
export async function loadPicture(path: string): Promise<Blob> {
  const ref = doc(getDb(), path);
  // While it's being saved, use this device's copy. Asked in that moment, the server can say it isn't
  // there, and Firestore can then go on saying so until the page is reloaded.
  const own = await getDocFromCache(ref).catch(() => null);
  let snap = own?.exists() && own.metadata.hasPendingWrites ? own : await getDoc(ref);
  if (!snap.exists()) {
    await waitForPendingWrites(getDb());
    snap = await getDoc(ref);
  }
  if (!snap.exists() && own?.exists()) snap = own;
  const image = snap.data()?.image as Bytes | undefined;
  if (!image) throw new Error("The picture isn't there.");
  return new Blob([new Uint8Array(image.toUint8Array())], { type: "image/jpeg" });
}
