"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useCanReadBooks, useIsVisitor } from "@/components/auth/AuthGate";

/**
 * The textbooks are the owner's copies: shown only to the owner and people they ticked "Can read
 * textbooks" for. Visitors may read the freely available ones (openToVisitors) online, only.
 */
export function BooksGate({ openToVisitors = false, children }: { openToVisitors?: boolean; children: ReactNode }) {
  const canRead = useCanReadBooks();
  const visitor = useIsVisitor();
  if (canRead || (visitor && openToVisitors)) return children;
  if (visitor) {
    return (
      <div className="rounded-lg border border-zinc-200 bg-white p-6 text-sm dark:border-zinc-800 dark:bg-zinc-900">
        <p className="font-medium">This textbook isn&apos;t available in visitor mode.</p>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          Visitors can read{" "}
          <Link href="/textbooks?book=saasp-2026" className="text-teal-700 underline dark:text-teal-300">
            the SAASP antibiotic guide
          </Link>{" "}
          and{" "}
          <Link href="/textbooks/ibcc" className="text-teal-700 underline dark:text-teal-300">
            the IBCC
          </Link>
          . The page references in topic boxes still tell you where to look in your own copy.
        </p>
      </div>
    );
  }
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
