#!/usr/bin/env python3
"""Export the read-only reference tables of db/fcp_resources.sqlite to JSON in src/data/reference/,
for the app to import directly (no SQLite needed to read them).

  topics.json          every syllabus topic, in syllabus order, with its stable topics.id
  textbook-refs.json   Harrison's / Kumar & Clark references: chapter titles, page numbers, notes
  podcast-refs.json    podcast episodes linked to topics: show, title, date, link, matched term

The files hold only titles, page numbers, ids, podcast metadata and links: no textbook text.
Output is deterministic (fixed sort order, sorted keys, one record per line) so diffs stay small.
Review history (review_events, review_schedule) is yours and is never exported.

scripts/build_resources_db.py runs this after every build. To run it on its own:
Usage: python3 scripts/export_reference_json.py [database path] [output directory]
"""
import json, os, sqlite3, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_DB = os.path.join(ROOT, "db", "fcp_resources.sqlite")
DEFAULT_OUT = os.path.join(ROOT, "src", "data", "reference")


def rows(db, sql):
    cur = db.execute(sql)
    cols = [c[0] for c in cur.description]
    return [dict(zip(cols, r)) for r in cur.fetchall()]


def write(path, records):
    # One record per line: small, readable diffs when a few references change.
    body = ",\n".join(json.dumps(r, ensure_ascii=False, sort_keys=True, separators=(",", ":")) for r in records)
    with open(path, "w", encoding="utf-8") as f:
        f.write("[\n" + body + "\n]\n")


def export(db_path=DEFAULT_DB, out_dir=DEFAULT_OUT):
    db = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)  # read only: never touches your reviews
    os.makedirs(out_dir, exist_ok=True)

    topics = rows(db, """SELECT id, name, chapter, category, procedure_level AS procedureLevel,
                                syllabus_section AS syllabusSection
                         FROM topics ORDER BY sort_order, id""")
    textbook_refs = rows(db, """SELECT topic_id AS topicId, book, ref_type AS refType,
                                       chapter_number AS chapterNumber, chapter_title AS chapterTitle,
                                       book_page_start AS bookPageStart, book_page_end AS bookPageEnd,
                                       pdf_page_start AS pdfPageStart, pdf_page_end AS pdfPageEnd, note
                                FROM textbook_refs
                                ORDER BY topic_id, book, ref_type = 'mention', book_page_start, id""")
    podcast_refs = rows(db, """SELECT r.topic_id AS topicId, e.podcast, e.title, e.date, e.url,
                                      r.matched_term AS matchedTerm
                               FROM podcast_refs r JOIN podcast_episodes e ON e.id = r.episode_id
                               ORDER BY r.topic_id, e.date DESC, e.url""")
    db.close()

    for name, records in (("topics.json", topics), ("textbook-refs.json", textbook_refs),
                          ("podcast-refs.json", podcast_refs)):
        path = os.path.join(out_dir, name)
        write(path, records)
        print(f"wrote {os.path.relpath(path, ROOT)}: {len(records)} records, {os.path.getsize(path):,} bytes")


if __name__ == "__main__":
    export(*(sys.argv[1:3]))
