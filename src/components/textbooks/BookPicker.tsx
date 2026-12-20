"use client";

import { useRouter } from "next/navigation";
import { useIsVisitor } from "@/components/auth/AuthGate";

export const IBCC_VALUE = "ibcc";

/**
 * A dropdown of every textbook (and the IBCC), replacing the row of book buttons. Choosing one opens
 * it: a PDF book at /textbooks?book=…, keeping the chapters view if that's open; the IBCC at /textbooks/ibcc.
 */
export function BookPicker({
  books,
  current,
  chaptersView = false,
}: {
  /** openToVisitors: listed in visitor mode too (others are hidden from visitors). */
  books: { slug: string; title: string; openToVisitors?: boolean }[];
  /** The open book's slug, or IBCC_VALUE. */
  current: string;
  chaptersView?: boolean;
}) {
  const router = useRouter();
  const visitor = useIsVisitor();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="sr-only sm:not-sr-only sm:font-medium sm:text-zinc-600 sm:dark:text-zinc-300">Book</span>
      <select
        value={current}
        onChange={(e) => {
          const slug = e.target.value;
          router.push(
            slug === IBCC_VALUE
              ? "/textbooks/ibcc"
              : `/textbooks?book=${slug}${chaptersView ? "&view=chapters" : "&from=book%20list"}`,
          );
        }}
        className="max-w-[80vw] rounded-md border border-teal-600 bg-white px-3 py-1.5 text-sm font-medium text-teal-800 hover:bg-teal-50 dark:bg-zinc-900 dark:text-teal-200 dark:hover:bg-teal-950"
      >
        {books.filter((b) => !visitor || b.openToVisitors).map((b) => (
          <option key={b.slug} value={b.slug}>
            {b.title}
          </option>
        ))}
        <option value={IBCC_VALUE}>Internet Book of Critical Care (IBCC)</option>
      </select>
    </label>
  );
}
