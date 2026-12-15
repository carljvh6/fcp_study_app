"use client";

import { getBlob, getStorage, listAll, ref, uploadBytesResumable } from "firebase/storage";
import { useCallback, useEffect, useState } from "react";
import { getFirebaseApp } from "@/lib/firebase/client";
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

/** Which guidelines have a PDF in the bucket. */
export function useGuidelinePdfs(): GuidelinePdfs {
  const [state, setState] = useState<{ ids: Set<string> | null; error: string | null }>({ ids: null, error: null });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    listAll(ref(storage(), GUIDELINES_FOLDER))
      .then((res) => {
        if (live) setState({ ids: new Set(res.items.filter((i) => i.name.endsWith(".pdf")).map((i) => i.name.slice(0, -4))), error: null });
      })
      .catch((err: unknown) => {
        if (live) setState({ ids: new Set(), error: err instanceof Error ? err.message : String(err) });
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
  const task = uploadBytesResumable(ref(storage(), guidelinePdfPath(id)), file, { contentType: "application/pdf" });
  if (onProgress) task.on("state_changed", (s) => onProgress(s.bytesTransferred, s.totalBytes));
  return task;
}

/** The PDF's bytes, read with your sign-in (no shareable link is made). */
export async function guidelinePdfBlob(id: string): Promise<Blob> {
  const blob = await getBlob(ref(storage(), guidelinePdfPath(id)));
  return new Blob([blob], { type: "application/pdf" });
}
