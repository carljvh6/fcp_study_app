"use client";

import { getBlob, getStorage, listAll, ref, uploadBytesResumable } from "firebase/storage";
import { useCallback, useEffect, useState } from "react";
import { getFirebaseApp } from "@/lib/firebase/client";
import { cachedGuidelineIds, deleteCachedFile, getCachedFile, guidelineKey, putCachedFile } from "@/lib/offline/files";
import { getOfflineSettings } from "@/lib/offline/settings";
import { GUIDELINES_FOLDER } from "./data";

/**
 * Guideline PDFs in the private Storage bucket: guidelines/<id>.pdf. The owner and approved users
 * who may read the textbooks can read them (storage.rules); only the owner can upload.
 */

const storage = () => getStorage(getFirebaseApp());
export const guidelinePdfPath = (id: string) => `${GUIDELINES_FOLDER}/${id}.pdf`;

export type GuidelinePdfs = {
  /** Ids of the guidelines that have a PDF in the bucket; null while loading. */
  ids: Set<string> | null;
  /** Set when the list couldn't be read (e.g. not allowed to read the PDFs). */
  error: string | null;
  reload: () => void;
};

const IDS_KEY = "guideline-pdf-ids";

/** Ids of the guidelines with a PDF in the bucket. */
export async function listGuidelinePdfIds(): Promise<string[]> {
  const res = await listAll(ref(storage(), GUIDELINES_FOLDER));
  return res.items.filter((i) => i.name.endsWith(".pdf")).map((i) => i.name.slice(0, -4));
}

/** Which guidelines have a PDF in the bucket. */
export function useGuidelinePdfs(): GuidelinePdfs {
  const [state, setState] = useState<{ ids: Set<string> | null; error: string | null }>({ ids: null, error: null });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    listGuidelinePdfIds()
      .then((ids) => {
        localStorage.setItem(IDS_KEY, JSON.stringify(ids));
        if (live) setState({ ids: new Set(ids), error: null });
      })
      .catch(async (err: unknown) => {
        // Offline (or the list failed): the list from last time, and the PDFs kept on this device.
        const remembered = JSON.parse(localStorage.getItem(IDS_KEY) ?? "null") as string[] | null;
        const kept = await cachedGuidelineIds().catch(() => []);
        if (!live) return;
        if (remembered || kept.length) setState({ ids: new Set([...(remembered ?? []), ...kept]), error: null });
        else setState({ ids: new Set(), error: err instanceof Error ? err.message : String(err) });
      });
    return () => {
      live = false;
    };
  }, [round]);
  const reload = useCallback(() => setRound((r) => r + 1), []);
  return { ...state, reload };
}

/** Upload (or replace) a guideline's PDF. Owner only. */
export function uploadGuidelinePdf(id: string, file: Blob, onProgress?: (sent: number, total: number) => void) {
  deleteCachedFile(guidelineKey(id)).catch(() => undefined); // a replaced PDF: drop the old copy on this device
  const task = uploadBytesResumable(ref(storage(), guidelinePdfPath(id)), file, { contentType: "application/pdf" });
  if (onProgress) task.on("state_changed", (s) => onProgress(s.bytesTransferred, s.totalBytes));
  return task;
}

/**
 * The PDF's bytes: the copy on this device if there is one, else read with your sign-in (no
 * shareable link is made). With "Keep everything on this device" on, it's kept here too.
 */
export async function guidelinePdfBlob(id: string): Promise<Blob> {
  const kept = await getCachedFile(guidelineKey(id)).catch(() => null);
  if (kept) return new Blob([kept], { type: "application/pdf" });
  const blob = new Blob([await getBlob(ref(storage(), guidelinePdfPath(id)))], { type: "application/pdf" });
  if (getOfflineSettings().keepEverything) putCachedFile(guidelineKey(id), blob).catch(() => undefined);
  return blob;
}

/** Keep the PDF on this device (if it isn't already). Returns whether it downloaded it. */
export async function keepGuidelineOffline(id: string) {
  if (await getCachedFile(guidelineKey(id))) return false;
  await putCachedFile(guidelineKey(id), new Blob([await getBlob(ref(storage(), guidelinePdfPath(id)))], { type: "application/pdf" }));
  return true;
}
