import "server-only";
import Database from "better-sqlite3";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { podcastIndex } from "@/lib/podcasts";
import { listTextbooks } from "@/lib/textbooks";
import type { GroupKind } from "@/lib/syllabus/types";
import type { PodcastRef, TextbookRef, TopicResources } from "./types";

/**
 * Built and updated in place by scripts/build_resources_db.py from the page maps and the podcast
 * index in docs/. Also holds your review history (review_events, review_schedule), which the
 * script leaves alone.
 */
export const RESOURCES_DB_PATH = path.join(process.cwd(), "db", "fcp_resources.sqlite");

let db: Database.Database | null = null;
let openedAt = 0;

/** The database connection, shared with the review store. Reopened if the file is replaced. */
export function openResourcesDb() {
  if (!existsSync(RESOURCES_DB_PATH)) {
    throw new Error("The resources database is missing. Run python3 scripts/build_resources_db.py.");
  }
  // Reopen when the file changes: the build script may have updated it. (Our own review writes
  // change it too, which just costs a cheap reopen.)
  const mtime = statSync(RESOURCES_DB_PATH).mtimeMs;
  if (!db || mtime !== openedAt) {
    db?.close();
    db = new Database(RESOURCES_DB_PATH, { fileMustExist: true });
    db.pragma("foreign_keys = ON");
    topicIndex = null;
    openedAt = mtime;
  }
  return db;
}

const open = openResourcesDb;

/** Same normalisation as norm() in the build script, so syllabus text matches the topics table. */
function norm(text: string) {
  return text
    .normalize("NFKC")
    .replace(/’/g, "'")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type TopicRow = {
  id: number;
  name: string;
  chapter: string;
  category: string;
  procedure_level: string | null;
  syllabus_section: string;
};

let topicIndex: Map<string, TopicRow> | null = null;

/** topics.category for each kind of syllabus group. */
const CATEGORY_FOR_KIND: Record<GroupKind, string> = {
  presentations: "presentation",
  "must-know": "must_know",
  "must-recognise": "must_recognise",
  procedures: "procedure",
  interpretation: "interpretation",
  other: "topic",
};

/**
 * A topic is identified by section, category and name: some tests appear twice in a section, as a
 * procedure and under interpretation. Without a kind, the first topic with that section and name.
 */
function findTopic(section: string, name: string, kind?: GroupKind) {
  const d = open();
  if (!topicIndex) {
    const rows = d
      .prepare("SELECT id, name, chapter, category, procedure_level, syllabus_section FROM topics ORDER BY sort_order")
      .all() as TopicRow[];
    topicIndex = new Map();
    for (const r of rows) {
      topicIndex.set(`${norm(r.syllabus_section)}|${r.category}|${norm(r.name)}`, r);
      const loose = `${norm(r.syllabus_section)}|${norm(r.name)}`;
      if (!topicIndex.has(loose)) topicIndex.set(loose, r);
    }
  }
  const category = kind && CATEGORY_FOR_KIND[kind];
  return (
    (category && topicIndex.get(`${norm(section)}|${category}|${norm(name)}`)) ||
    topicIndex.get(`${norm(section)}|${norm(name)}`) ||
    null
  );
}

/**
 * Textbook references and podcast episodes for one syllabus entry, looked up by its section
 * heading (as written in the syllabus) and its bullet text. Null if the database doesn't have it.
 */
export async function getTopicResources(
  section: string,
  name: string,
  kind?: GroupKind,
): Promise<TopicResources | null> {
  const topic = findTopic(section, name, kind);
  if (!topic) return null;

  const books = await listTextbooks();
  const slugFor = (book: string) => {
    const word = book.toLowerCase().startsWith("harrison") ? "harrison" : "kumar";
    return books.find((b) => b.fileName.toLowerCase().includes(word))?.slug ?? null;
  };

  const textbooks = (
    open()
      .prepare(
        `SELECT book, ref_type, chapter_number, chapter_title, book_page_start, book_page_end,
                pdf_page_start, note
         FROM textbook_refs WHERE topic_id = ?
         ORDER BY book, ref_type = 'mention', book_page_start`,
      )
      .all(topic.id) as {
      book: string;
      ref_type: "chapter" | "mention";
      chapter_number: string | null;
      chapter_title: string | null;
      book_page_start: number | null;
      book_page_end: number | null;
      pdf_page_start: number | null;
      note: string | null;
    }[]
  ).map(
    (r): TextbookRef => ({
      book: r.book,
      textbookSlug: slugFor(r.book),
      refType: r.ref_type,
      chapterNumber: r.chapter_number,
      chapterTitle: r.chapter_title,
      bookPageStart: r.book_page_start,
      bookPageEnd: r.book_page_end,
      pdfPageStart: r.pdf_page_start,
      note: r.note,
    }),
  );

  const byLink = new Map(podcastIndex.episodes.map((e) => [e.link, e]));
  const showNames = new Map(podcastIndex.shows.map((s) => [s.slug, s.name]));
  const podcasts = (
    open()
      .prepare(
        `SELECT e.podcast, e.title, e.date, e.url, r.matched_term
         FROM podcast_refs r JOIN podcast_episodes e ON e.id = r.episode_id
         WHERE r.topic_id = ? ORDER BY e.date DESC`,
      )
      .all(topic.id) as { podcast: string; title: string; date: string | null; url: string; matched_term: string }[]
  ).map((r): PodcastRef => {
    const episode = byLink.get(r.url);
    return {
      id: episode?.id ?? r.url,
      show: episode?.show ?? null,
      showName: (episode && showNames.get(episode.show)) ?? r.podcast,
      title: r.title,
      date: r.date ?? "",
      link: r.url,
      matchedTerm: r.matched_term,
    };
  });

  return {
    id: topic.id,
    name: topic.name,
    chapter: topic.chapter,
    category: topic.category,
    procedureLevel: topic.procedure_level,
    textbooks,
    podcasts,
  };
}
