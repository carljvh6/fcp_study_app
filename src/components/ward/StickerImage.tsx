"use client";

import { useEffect, useState } from "react";
import { loadSticker } from "@/lib/ward/sticker";

/** A patient's saved sticker picture. Give it a key that changes with stickerAt to reload it. */
export function StickerImage({ patientId, className }: { patientId: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    let made: string | null = null;
    loadSticker(patientId).then(
      (blob) => {
        if (!live) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      },
      (err: unknown) => live && setError(err instanceof Error ? err.message : String(err)),
    );
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [patientId]);
  if (error) return <p className="text-sm text-rose-600 dark:text-rose-400">Couldn&apos;t load the picture: {error}</p>;
  if (!url) return <p className="text-sm text-zinc-500">Loading picture…</p>;
  // eslint-disable-next-line @next/next/no-img-element -- a local blob
  return <img src={url} alt="Patient sticker" className={className} />;
}
