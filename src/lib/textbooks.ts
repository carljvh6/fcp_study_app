import "server-only";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { slugify } from "@/lib/syllabus/parse";

/**
 * Textbook PDFs live in docs/ on this computer. They're git-ignored (too big and copyrighted),
 * so the list is read from disk on each request.
 */
const DOCS_DIR = path.join(process.cwd(), "docs");

/** Only these books show in the reader for now. Matched against the file name. */
const BOOKS: { match: RegExp; title: string }[] = [
  { match: /kumar/i, title: "Kumar & Clark’s Clinical Medicine" },
  { match: /harrison/i, title: "Harrison’s Principles of Internal Medicine" },
];

export type Textbook = {
  slug: string;
  title: string;
  fileName: string;
  sizeBytes: number;
  /** Changes when the file changes. Added to the PDF's URL so the browser never reuses a stale copy. */
  version: string;
};

export async function listTextbooks(): Promise<Textbook[]> {
  let names: string[];
  try {
    names = await readdir(DOCS_DIR);
  } catch {
    return [];
  }
  const books = await Promise.all(
    names
      .filter((name) => name.toLowerCase().endsWith(".pdf"))
      .map(async (fileName) => {
        const book = BOOKS.find((b) => b.match.test(fileName));
        if (!book) return null;
        const info = await stat(path.join(DOCS_DIR, fileName));
        if (!info.isFile()) return null;
        const edition = fileName.match(/\b(\d+)(?:st|nd|rd|th|e)\b/i)?.[1];
        return {
          slug: slugify(fileName.replace(/\.pdf$/i, "")),
          title: edition ? `${book.title} (${ordinal(Number(edition))} ed.)` : book.title,
          fileName,
          sizeBytes: info.size,
          version: `${info.size}-${Math.round(info.mtimeMs)}`,
        } satisfies Textbook;
      }),
  );
  return books
    .filter((b): b is Textbook => b !== null)
    .sort((a, b) => a.title.localeCompare(b.title));
}

/** Resolve a slug to its file path. Only files that listTextbooks() returns can be opened. */
export async function textbookPath(slug: string): Promise<{ book: Textbook; filePath: string } | null> {
  const book = (await listTextbooks()).find((b) => b.slug === slug);
  return book ? { book, filePath: path.join(DOCS_DIR, book.fileName) } : null;
}

function ordinal(n: number) {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${suffix}`;
}
