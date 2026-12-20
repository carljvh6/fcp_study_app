import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BooksGate } from "@/components/textbooks/BooksGate";
import { ChaptersPanel } from "@/components/textbooks/ChaptersPanel";
import { LastRead } from "@/components/textbooks/LastRead";
import { OfflineBook } from "@/components/textbooks/OfflineBook";
import { PdfFrame } from "@/components/textbooks/PdfFrame";
import { SearchIndexDownload } from "@/components/textbooks/SearchIndexDownload";
import { TextbookSearch } from "@/components/textbooks/TextbookSearch";
import { bookChapterFor } from "@/lib/resources/reference";
import { DEFAULT_TEXTBOOK, findTextbook, TEXTBOOKS } from "@/lib/textbooks";

export const metadata: Metadata = {
  title: "Textbooks",
};

async function Reader({ searchParams }: { searchParams: PageProps<"/textbooks">["searchParams"] }) {
  const { book: requested, page: rawPage, from, view } = await searchParams;
  const requestedSlug = Array.isArray(requested) ? requested[0] : requested;
  // Older links used slugs made from the PDF's file name; findTextbook still understands them.
  const found = findTextbook(requestedSlug);
  const current = found ?? DEFAULT_TEXTBOOK;
  // ?page= opens the book at that page (the PDF's own page number, not the printed one).
  const page = Number(Array.isArray(rawPage) ? rawPage[0] : rawPage);
  const openedPage = found && Number.isInteger(page) && page > 0 ? page : null;
  const showChapters = view === "chapters";
  const bookButtons = TEXTBOOKS.map((b) => (
    <Link
      key={b.slug}
      href={`/textbooks?book=${b.slug}${showChapters ? "&view=chapters" : "&from=book%20list"}`}
      aria-current={b.slug === current.slug ? "page" : undefined}
      className={`rounded-md border px-3 py-1.5 text-sm ${
        b.slug === current.slug
          ? "border-teal-600 bg-teal-50 font-medium text-teal-800 dark:bg-teal-950 dark:text-teal-200"
          : "border-zinc-300 bg-white hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
      }`}
    >
      {b.title}
    </Link>
  )).concat(
    <Link
      key="ibcc"
      href="/textbooks/ibcc"
      title="Internet Book of Critical Care: live chapters from emcrit.org, shown in the app"
      className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
    >
      Internet Book of Critical Care (IBCC)
    </Link>,
  );
  const viewToggle = (
    <Link
      href={showChapters ? `/textbooks?book=${current.slug}&from=chapters` : `/textbooks?book=${current.slug}&view=chapters`}
      className="rounded-md border border-teal-600 px-3 py-1.5 text-sm font-medium text-teal-700 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-950"
    >
      {showChapters ? "📖 Back to the reader" : "☰ Chapters"}
    </Link>
  );
  return (
    <div className="flex flex-col gap-3">
      <TextbookSearch books={TEXTBOOKS.map((b) => ({ slug: b.slug, title: b.title }))} />
      <LastRead books={TEXTBOOKS.map((b) => ({ slug: b.slug, title: b.title, short: b.shortTitle }))} />
      {showChapters ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {bookButtons}
            {viewToggle}
          </div>
          <ChaptersPanel bookSlug={current.slug} />
        </>
      ) : (
        <PdfFrame
          key={`${current.slug}#${openedPage ?? ""}`}
          book={current.slug}
          page={openedPage}
          title={current.title}
          history={{
            bookSlug: current.slug,
            bookTitle: current.title,
            pdfPage: openedPage,
            bookChapter: openedPage ? bookChapterFor(current.refBook, openedPage) : null,
            source: typeof from === "string" ? from : requested ? "link" : "textbooks tab",
          }}
        >
          {bookButtons}
          {viewToggle}
          <span className="ml-auto flex flex-wrap items-center gap-3">
            <OfflineBook slug={current.slug} />
            <SearchIndexDownload />
          </span>
        </PdfFrame>
      )}
    </div>
  );
}

export default function TextbooksPage(props: PageProps<"/textbooks">) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Textbooks</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Read Harrison&apos;s and Kumar &amp; Clark from your Firebase Storage. Search both books below, or jump to a
          page in the reader. Open Chapters to mark how important each chapter is and how far you are. A book
          opens where you left off. Download a book to read it offline on this device.{" "}
          <Link href="/textbooks/ibcc" className="text-teal-700 underline dark:text-teal-300">
            The Internet Book of Critical Care
          </Link>{" "}
          opens its chapters live from emcrit.org inside the app (online only).
        </p>
      </div>
      <BooksGate>
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
          <Reader searchParams={props.searchParams} />
        </Suspense>
      </BooksGate>
    </div>
  );
}
