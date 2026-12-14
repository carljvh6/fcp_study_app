"use client";

import Link from "next/link";
import { useReaderState } from "@/lib/chapters/client";
import { chapterAt } from "@/lib/chapters/data";

/** "Last read" for each book you've opened, linking back to that page. */
export function LastRead({ books }: { books: { slug: string; title: string; short: string }[] }) {
  const { data } = useReaderState();
  const opened = books.filter((b) => data?.[b.slug]);
  if (!opened.length) return null;
  return (
    <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-zinc-600 dark:text-zinc-400">
      <span className="font-medium text-zinc-700 dark:text-zinc-300">Last read:</span>
      {opened.map((b) => {
        const position = data![b.slug];
        const chapter = chapterAt(b.slug, position.page);
        return (
          <Link
            key={b.slug}
            href={`/textbooks?book=${b.slug}&page=${position.page}&from=last%20read`}
            title={`Open ${b.title} at page ${position.page}`}
            className="hover:text-teal-700 hover:underline dark:hover:text-teal-300"
          >
            <span className="font-medium">{b.short}</span>
            {" — "}
            {chapter ? `Ch. ${chapter.number} ${chapter.title}, ` : ""}p. {position.page}
          </Link>
        );
      })}
    </p>
  );
}
