// Builds src/data/chapters.json, the chapter list of each textbook, from the bookmarks (outline)
// of the PDFs in docs/. Only titles and page numbers are kept, no book text.
//
//   node scripts/build_chapter_lists.mjs            (PDFs in docs/)
//   PDF_DIR=/path/to/pdfs node scripts/build_chapter_lists.mjs
//
// PDF pages are the page in the file (what the reader opens). Book pages are the printed numbers:
// Harrison's is PDF page − 43 throughout; Kumar & Clark's come from docs/kumar-clark-9e-contents.md.
// A chapter runs to the page before the next one starts (or that page, if the next starts on it).

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const DOCS = join(ROOT, "docs");

const BOOKS = [
  { slug: "harrison-22e", match: /harrison/i, bookPageOffset: 43 },
  { slug: "kumar-clark-9e", match: /kumar/i, contents: "kumar-clark-9e-contents.md" },
];

async function outlineOf(file) {
  const doc = await getDocument({ data: new Uint8Array(readFileSync(file)), verbosity: 0 }).promise;
  const flat = [];
  async function walk(items, depth) {
    for (const it of items ?? []) {
      let dest = it.dest;
      if (typeof dest === "string") dest = await doc.getDestination(dest);
      const page = dest ? (await doc.getPageIndex(dest[0])) + 1 : null;
      flat.push({ title: it.title.trim(), page, depth });
      if (depth < 1) await walk(it.items, depth + 1);
    }
  }
  await walk(await doc.getOutline(), 0);
  return { numPages: doc.numPages, flat };
}

/** Printed start page per chapter number, from the contents list in docs/. */
function bookPagesFromContents(name) {
  const pages = new Map();
  for (const line of readFileSync(join(DOCS, name), "utf8").split("\n")) {
    const m = /^ {2}- \*\*(\d+) .*?\*\* — book p\. (\d+)/.exec(line);
    if (m) pages.set(m[1], Number(m[2]));
  }
  return pages;
}

const result = {};
const PDF_DIR = process.env.PDF_DIR ?? DOCS;
const pdfs = readdirSync(PDF_DIR).filter((f) => f.toLowerCase().endsWith(".pdf"));
for (const book of BOOKS) {
  const file = pdfs.find((f) => book.match.test(f));
  if (!file) throw new Error(`No PDF for ${book.slug} in docs/`);
  const { numPages, flat } = await outlineOf(join(PDF_DIR, file));
  const printed = book.contents ? bookPagesFromContents(book.contents) : null;

  let part = null;
  const chapters = [];
  let endOfBook = numPages;
  for (const { title, page } of flat) {
    if (/^index$/i.test(title) && page) endOfBook = page - 1;
    // Harrison: "PART 2 …", "SECTION 1 …". Kumar & Clark: "Section 1 …" (its only grouping).
    const p = /^PART (\d+) (.+)$/.exec(title);
    const s = /^SECTION (\d+) (.+)$/i.exec(title);
    if (p) part = { part: `Part ${p[1]}: ${p[2]}`, section: null };
    else if (s && book.slug === "harrison-22e") part = { ...part, section: `Section ${s[1]}: ${s[2]}` };
    else if (s) part = { part: `Section ${s[1]}: ${s[2]}`, section: null };
    const c = /^(\d+) (.+)$/.exec(title);
    if (c && page) {
      chapters.push({
        id: c[1],
        number: Number(c[1]),
        title: c[2],
        part: part?.part ?? null,
        section: part?.section ?? null,
        pdfPageStart: page,
        pdfPageEnd: page,
        bookPageStart: book.bookPageOffset ? page - book.bookPageOffset : (printed?.get(c[1]) ?? null),
      });
    }
  }
  chapters.sort((a, b) => a.number - b.number);
  chapters.forEach((ch, i) => {
    const next = chapters[i + 1]?.pdfPageStart ?? endOfBook + 1;
    ch.pdfPageEnd = Math.max(ch.pdfPageStart, next - 1);
  });
  result[book.slug] = chapters;
  console.log(`${book.slug}: ${chapters.length} chapters`);
}

writeFileSync(join(ROOT, "src/data/chapters.json"), JSON.stringify(result, null, 1) + "\n");
