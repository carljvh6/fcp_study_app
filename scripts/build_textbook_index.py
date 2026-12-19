#!/usr/bin/env python3
"""Build db/textbook_search.sqlite: a full-text index of every page of the textbook PDFs.

Reads the Harrison's, Kumar & Clark, Talley & O'Connor and SAASP antibiotic guide PDFs in docs/
(any PDF with "harrison", "kumar", "talley" or "saasp" in its name), extracts each page's text with pdftotext (from
poppler: `brew install poppler`), and stores it in an SQLite FTS5 table that the Textbooks tab searches.

The index holds the books' text, so like the PDFs it stays on this computer (it's git-ignored).
Rebuild it when you add or replace a PDF:

    python3 scripts/build_textbook_index.py
"""
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.path.join(ROOT, "docs")
OUT = os.path.join(ROOT, "db", "textbook_search.sqlite")
BOOKS = [("harrison", "Harrison's 22e"), ("kumar", "Kumar & Clark 9e"), ("saasp", "SAASP antibiotic guide 2026"),
         ("talley", "Talley & O'Connor 9e")]


def page_texts(pdf):
    """Each page's text, in order. pdftotext separates pages with a form feed."""
    out = subprocess.run(["pdftotext", "-enc", "UTF-8", pdf, "-"], check=True, capture_output=True).stdout
    pages = out.decode("utf-8", errors="replace").split("\f")
    if pages and not pages[-1].strip():
        pages.pop()  # the text ends with a form feed
    # Join words hyphenated across line ends ("infec-\ntion"), then collapse whitespace.
    return [re.sub(r"\s+", " ", re.sub(r"(\w)-\n(\w)", r"\1\2", p)).strip() for p in pages]


def main():
    if not shutil.which("pdftotext"):
        sys.exit("pdftotext not found. Install poppler: brew install poppler")
    pdfs = []
    for name in sorted(os.listdir(DOCS)):
        if name.lower().endswith(".pdf"):
            for key, label in BOOKS:
                if key in name.lower():
                    pdfs.append((name, label))
    if not pdfs:
        sys.exit("No textbook PDF found in docs/")

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tmp = OUT + ".tmp"
    if os.path.exists(tmp):
        os.remove(tmp)
    db = sqlite3.connect(tmp)
    db.executescript("""
CREATE TABLE books (
  id INTEGER PRIMARY KEY,
  file_name TEXT NOT NULL UNIQUE,   -- the PDF in docs/, matched to the Textbooks tab by name
  label TEXT NOT NULL,
  page_count INTEGER NOT NULL
);
-- One row per PDF page. rowid is unused; book_id and page are stored unindexed.
CREATE VIRTUAL TABLE pages USING fts5(
  text,
  book_id UNINDEXED,
  page UNINDEXED,                    -- PDF page number, from 1
  tokenize = 'porter unicode61 remove_diacritics 2'
);
""")
    for book_id, (name, label) in enumerate(pdfs, start=1):
        start = time.time()
        texts = page_texts(os.path.join(DOCS, name))
        db.execute("INSERT INTO books VALUES (?, ?, ?, ?)", (book_id, name, label, len(texts)))
        db.executemany(
            "INSERT INTO pages (text, book_id, page) VALUES (?, ?, ?)",
            ((t, book_id, i) for i, t in enumerate(texts, start=1) if t),
        )
        empty = sum(1 for t in texts if not t)
        print(f"{label}: {len(texts)} pages ({empty} without text) in {time.time() - start:.0f}s")
    db.execute("INSERT INTO pages(pages) VALUES ('optimize')")
    db.commit()
    db.close()
    os.replace(tmp, OUT)
    print(f"wrote {OUT} ({os.path.getsize(OUT) / 1024 ** 2:.0f} MB)")


if __name__ == "__main__":
    main()
