/**
 * The textbooks in the reader. The PDFs themselves are in the private Firebase Storage bucket under
 * books/ (only the owner can read them; see storage.rules), never in the repo or on the server.
 * Each book's file there is found by name: the first PDF in books/ whose name matches `match`
 * (see src/lib/textbook-storage.ts). To pin an exact object instead, set `storagePath`.
 */
/** The books as named in the page maps and reference data (src/data/reference). */
export type RefBook = "Harrison 22e" | "Kumar & Clark 9e" | "SAASP 2026" | "Talley & O'Connor 9e";

export type Textbook = {
  slug: string;
  title: string;
  /** A short name, e.g. for "Last read". */
  shortTitle: string;
  /** The book as named in the page maps and reference data (src/data/reference). */
  refBook: RefBook;
  /** Matches the book's file name, in books/ in Storage and in docs/ for the search index. */
  match: RegExp;
  /** Exact object path in the bucket, if you'd rather not rely on the name match. */
  storagePath?: string;
  /**
   * Freely available, so visitors (no Google account) may read it online. Keep in step with the
   * books/ rule in storage.rules. Never set this for a paid, copyrighted textbook.
   */
  openToVisitors?: boolean;
};

export const TEXTBOOKS: readonly Textbook[] = [
  {
    slug: "harrison-22e",
    title: "Harrison’s Principles of Internal Medicine (22nd ed.)",
    shortTitle: "Harrison’s",
    refBook: "Harrison 22e",
    match: /harrison/i,
  },
  {
    slug: "kumar-clark-9e",
    title: "Kumar & Clark’s Clinical Medicine (9th ed.)",
    shortTitle: "Kumar & Clark",
    refBook: "Kumar & Clark 9e",
    match: /kumar/i,
  },
  {
    slug: "saasp-2026",
    title: "SAASP Guide to Antibiotic Prescribing for Adults in South Africa (2026)",
    shortTitle: "SAASP antibiotics",
    refBook: "SAASP 2026",
    match: /saasp|antibiotic.?prescribing/i,
    openToVisitors: true,
  },
  {
    slug: "talley-oconnor-9e",
    title: "Talley and O’Connor’s Examination Medicine (9th ed.)",
    shortTitle: "Talley & O’Connor",
    refBook: "Talley & O'Connor 9e",
    match: /talley/i,
  },
];

/** The book the Textbooks tab opens when no book is asked for. */
export const DEFAULT_TEXTBOOK: Textbook = TEXTBOOKS.find((b) => b.slug === "kumar-clark-9e") ?? TEXTBOOKS[0];

/** The folder in the Storage bucket that holds the PDFs. */
export const BOOKS_FOLDER = "books";

/**
 * A book by slug. Older links and history entries used slugs made from the PDF's file name; those
 * still work, matched on the book's name.
 */
export function findTextbook(slug: string | null | undefined): Textbook | null {
  if (!slug) return null;
  return TEXTBOOKS.find((b) => b.slug === slug) ?? TEXTBOOKS.find((b) => b.match.test(slug)) ?? null;
}

/** Kept for the server code that lists books (search, resources box). */
export async function listTextbooks(): Promise<readonly Textbook[]> {
  return TEXTBOOKS;
}
