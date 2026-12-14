"use client";

import type { ReactNode } from "react";
import { useCanReadBooks } from "@/components/auth/AuthGate";

/** The textbooks are the owner's copies: shown only to the owner and people they ticked "Can read textbooks" for. */
export function BooksGate({ children }: { children: ReactNode }) {
  if (useCanReadBooks()) return children;
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-6 text-sm dark:border-zinc-800 dark:bg-zinc-900">
      <p className="font-medium">Textbooks aren&apos;t shared with your account.</p>
      <p className="mt-1 text-zinc-600 dark:text-zinc-400">
        The books here are the app owner&apos;s own copies. Ask them if you need access; the page references in topic
        boxes still tell you where to look in your own copy.
      </p>
    </div>
  );
}
