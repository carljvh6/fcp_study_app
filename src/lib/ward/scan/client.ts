"use client";

import type { Answer } from "./ocr.worker";
import type { Word } from "./readPatients";

/** Larger than this takes more memory without reading better. */
const MAX_SIDE = 4000;

/** The photo as it will be read, to show next to what was. */
export async function openPhoto(file: Blob): Promise<ImageBitmap> {
  const photo = await createImageBitmap(file).catch(() => {
    throw new Error("This browser can't read that picture. Try a JPEG or PNG.");
  });
  const scale = MAX_SIDE / Math.max(photo.width, photo.height);
  if (scale >= 1) return photo;
  const small = await createImageBitmap(photo, { resizeWidth: Math.round(photo.width * scale), resizeHeight: Math.round(photo.height * scale), resizeQuality: "high" });
  photo.close();
  return small;
}

/**
 * The words on the photo, read on this device. onProgress: pieces of text read so far, of how many (0 while
 * it's still looking for them).
 */
export async function readWords(photo: ImageBitmap, onProgress: (done: number, of: number) => void, signal: AbortSignal): Promise<Word[]> {
  const copy = await createImageBitmap(photo);
  return new Promise<Word[]>((resolve, reject) => {
    const worker = new Worker(new URL("./ocr.worker.ts", import.meta.url), { type: "module" });
    // A worker per photo: closing it gives back the memory, which is a lot for a phone.
    const finish = (then: () => void) => {
      worker.terminate();
      signal.removeEventListener("abort", abort);
      then();
    };
    const abort = () => finish(() => reject(signal.reason));
    signal.addEventListener("abort", abort);
    if (signal.aborted) return abort();
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (data.type === "progress") onProgress(data.done, data.of);
      else if (data.type === "words") finish(() => resolve(data.words));
      else finish(() => reject(new Error(data.error)));
    };
    worker.onerror = (e) => finish(() => reject(new Error(e.message || "Reading the photo stopped.")));
    worker.postMessage(copy, [copy]);
  });
}
