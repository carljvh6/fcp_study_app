"use client";

import type { ReactNode } from "react";
import { useIsVisitor } from "./AuthGate";

/** Hides a page from visitors (no Google account), with a short note saying why; without `what`, just hides it. */
export function NoVisitors({ what, children }: { what?: string; children: ReactNode }) {
  if (!useIsVisitor()) return children;
  if (!what) return null;
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-6 text-sm dark:border-zinc-800 dark:bg-zinc-900">
      <p className="font-medium">{what} isn&apos;t available in visitor mode.</p>
      <p className="mt-1 text-zinc-600 dark:text-zinc-400">Sign in with Google and ask for access to use it.</p>
    </div>
  );
}
