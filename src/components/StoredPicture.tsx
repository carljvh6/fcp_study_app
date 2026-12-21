"use client";

import { useEffect, useState } from "react";
import { loadPicture } from "@/lib/picture";

/** A picture kept in Firestore, by its document's path (src/lib/picture.ts). */
export function StoredPicture({ path, alt, className }: { path: string; alt: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    let made: string | null = null;
    loadPicture(path).then(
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
  }, [path]);
  if (error) return <p className="text-sm text-rose-600 dark:text-rose-400">Couldn&apos;t load the picture: {error}</p>;
  if (!url) return <p className="text-sm text-zinc-500">Loading picture…</p>;
  // eslint-disable-next-line @next/next/no-img-element -- a local blob
  return <img src={url} alt={alt} className={className} />;
}
