import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PdfFrame } from "@/components/textbooks/PdfFrame";
import { TextbookSearch } from "@/components/textbooks/TextbookSearch";
import { bookChapterFor } from "@/lib/resources/reference";
import { listTextbooks } from "@/lib/textbooks";

export const metadata: Metadata = {
  title: "Textbooks",
};

function formatSize(bytes: number) {
  return bytes >= 1024 ** 3
    ? `${(bytes / 1024 ** 3).toFixed(1)} GB`
    : `${Math.round(bytes / 1024 ** 2)} MB`;
}

async function Reader({ searchParams }: { searchParams: PageProps<"/textbooks">["searchParams"] }) {
  await connection(); // the PDFs are local files that can change, so list them per request
  const books = await listTextbooks();
  const { book: requested, page: rawPage, from } = await searchParams;
  const current = books.find((b) => b.slug === requested) ?? books[0];

  if (books.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-zinc-300 p-8 text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
        No textbooks found. Put the Kumar &amp; Clark or Harrison&apos;s PDF in the{" "}
        <code>docs/</code> folder of this project (with &ldquo;Kumar&rdquo; or &ldquo;Harrison&rdquo;
        in the file name), then reload.
      </div>
    );
  }

  // ?v= is the file's size and modified time: a new URL for a new file. It also skips any copy the
  // browser cached before the PDF route stopped crashing on cancelled requests.
  const src = `/api/textbooks/${current.slug}?v=${current.version}`;
  // ?page= opens the PDF at that page (the PDF's own page number, not the printed one).
  const page = Number(Array.isArray(rawPage) ? rawPage[0] : rawPage);
  const frameSrc = current.slug === requested && Number.isInteger(page) && page > 0 ? `${src}#page=${page}` : src;
  const openedPage = frameSrc.includes("#page=") ? page : null;
  return (
    <div className="flex flex-col gap-3">
      <TextbookSearch books={books.map((b) => ({ slug: b.slug, title: b.title }))} />
      <PdfFrame
        key={frameSrc}
        src={frameSrc}
        title={current.title}
        history={{
          bookSlug: current.slug,
          bookTitle: current.title,
          pdfPage: openedPage,
          bookChapter: openedPage
            ? bookChapterFor(/harrison/i.test(current.title) ? "Harrison 22e" : "Kumar & Clark 9e", openedPage)
            : null,
          source: typeof from === "string" ? from : requested ? "link" : "textbooks tab",
        }}
      >
        {books.map((b) => (
          <Link
            key={b.slug}
            href={`/textbooks?book=${b.slug}&from=book%20list`}
            aria-current={b.slug === current.slug ? "page" : undefined}
            className={`rounded-md border px-3 py-1.5 text-sm ${
              b.slug === current.slug
                ? "border-teal-600 bg-teal-50 font-medium text-teal-800 dark:bg-teal-950 dark:text-teal-200"
                : "border-zinc-300 bg-white hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
            }`}
          >
            {b.title}
            <span className="ml-2 text-xs text-zinc-500">{formatSize(b.sizeBytes)}</span>
          </Link>
        ))}
        <a
          href={src}
          target="_blank"
          rel="noreferrer"
          className="ml-auto text-sm text-teal-700 hover:underline dark:text-teal-300"
        >
          Open in new tab ↗
        </a>
      </PdfFrame>
    </div>
  );
}

export default function TextbooksPage(props: PageProps<"/textbooks">) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Textbooks</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Read the textbook PDFs from this project&apos;s <code className="text-xs">docs/</code>{" "}
          folder. Search both books below, or use the viewer&apos;s own search and page controls inside a book.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <Reader searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
