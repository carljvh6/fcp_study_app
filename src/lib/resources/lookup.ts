import "server-only";
import { podcastIndex } from "@/lib/podcasts/index";
import { listTextbooks } from "@/lib/textbooks";
import { resourcesDb } from "./db";
import type { PodcastRef, TextbookRef, TopicResources } from "./types";

/** The syllabus parser's group kinds, mapped to the database's topic categories. */
const CATEGORY_BY_KIND: Record<string, string> = {
  presentations: "presentation",
  "must-know": "must_know",
  "must-recognise": "must_recognise",
  procedures: "procedure",
  interpretation: "interpretation",
  other: "topic",
};

type TopicRow = { id: number; name: string; chapter: string; category: string };
type TextbookRow = {
  book: string;
  ref_type: "chapter" | "mention";
  chapter_number: string | null;
  chapter_title: string | null;
  book_page_start: number | null;
  book_page_end: number | null;
  pdf_page_start: number | null;
  note: string | null;
};
type PodcastRow = { podcast: string; title: string; date: string | null; url: string; matched_term: string };

/**
 * Everything the resources database holds for one syllabus entry.
 * Returns undefined when the database hasn't been built, null when the topic isn't in it.
 */
export async function topicResources(
  section: string,
  name: string,
  kind: string,
): Promise<TopicResources | null | undefined> {
  const db = resourcesDb();
  if (!db) return undefined;

  const category = CATEGORY_BY_KIND[kind];
  const topic = (db
    .prepare(
      `SELECT id, name, chapter, category FROM topics
       WHERE syllabus_section = ? AND name = ? AND (? IS NULL OR category = ?)
       ORDER BY sort_order LIMIT 1`,
    )
    .get(section, name, category ?? null, category ?? null) ??
    db
      .prepare(`SELECT id, name, chapter, category FROM topics WHERE syllabus_section = ? AND name = ? LIMIT 1`)
      .get(section, name)) as TopicRow | undefined;
  if (!topic) return null;

  const books = await listTextbooks();
  const readerSlug = (book: string) =>
    books.find((b) => b.title.toLowerCase().startsWith(book.split(" ")[0].toLowerCase()))?.slug ?? null;

  const textbooks: TextbookRef[] = (
    db
      .prepare(
        `SELECT book, ref_type, chapter_number, chapter_title, book_page_start, book_page_end, pdf_page_start, note
         FROM textbook_refs WHERE topic_id = ?
         ORDER BY book DESC, CASE ref_type WHEN 'chapter' THEN 0 ELSE 1 END, book_page_start`,
      )
      .all(topic.id) as TextbookRow[]
  ).map((r) => {
    const slug = readerSlug(r.book);
    return {
      book: r.book,
      refType: r.ref_type,
      chapterNumber: r.chapter_number,
      chapterTitle: r.chapter_title,
      bookPageStart: r.book_page_start,
      bookPageEnd: r.book_page_end,
      pdfPageStart: r.pdf_page_start,
      note: r.note,
      readerHref: slug && r.pdf_page_start ? `/textbooks?book=${slug}&page=${r.pdf_page_start}` : null,
    };
  });

  const showByName = new Map(podcastIndex.shows.map((s) => [s.name, s]));
  const episodeByLink = new Map(podcastIndex.episodes.map((e) => [e.link, e]));
  const podcasts: PodcastRef[] = (
    db
      .prepare(
        `SELECT e.podcast, e.title, e.date, e.url, p.matched_term
         FROM podcast_refs p JOIN podcast_episodes e ON e.id = p.episode_id
         WHERE p.topic_id = ? ORDER BY e.date DESC`,
      )
      .all(topic.id) as PodcastRow[]
  ).map((r) => {
    const ep = episodeByLink.get(r.url);
    return {
      podcast: r.podcast,
      title: r.title,
      date: r.date,
      url: r.url,
      matchedTerm: r.matched_term,
      episode: ep
        ? { id: ep.id, show: ep.show, link: ep.link, showName: showByName.get(r.podcast)?.name ?? r.podcast }
        : null,
    };
  });

  return { name: topic.name, chapter: topic.chapter, category: topic.category, textbooks, podcasts };
}
