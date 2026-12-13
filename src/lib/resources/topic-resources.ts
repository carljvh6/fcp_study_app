import "server-only";
import { podcastIndex } from "@/lib/podcasts";
import { listTextbooks } from "@/lib/textbooks";
import type { GroupKind } from "@/lib/syllabus/types";
import { podcastRefsFor, textbookRefsFor, topics, type ReferenceTopic } from "./reference";
import type { PodcastRef, TextbookRef, TopicResources } from "./types";

/** Same normalisation as norm() in scripts/build_resources_db.py, so syllabus text matches topics. */
function norm(text: string) {
  return text
    .normalize("NFKC")
    .replace(/’/g, "'")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Topic category for each kind of syllabus group. */
const CATEGORY_FOR_KIND: Record<GroupKind, string> = {
  presentations: "presentation",
  "must-know": "must_know",
  "must-recognise": "must_recognise",
  procedures: "procedure",
  interpretation: "interpretation",
  other: "topic",
};

const topicIndex = new Map<string, ReferenceTopic>();
for (const t of topics) {
  topicIndex.set(`${norm(t.syllabusSection)}|${t.category}|${norm(t.name)}`, t);
  const loose = `${norm(t.syllabusSection)}|${norm(t.name)}`;
  if (!topicIndex.has(loose)) topicIndex.set(loose, t);
}

/**
 * A topic is identified by section, category and name: some tests appear twice in a section, as a
 * procedure and under interpretation. Without a kind, the first topic with that section and name.
 */
function findTopic(section: string, name: string, kind?: GroupKind) {
  const category = kind && CATEGORY_FOR_KIND[kind];
  return (
    (category && topicIndex.get(`${norm(section)}|${category}|${norm(name)}`)) ||
    topicIndex.get(`${norm(section)}|${norm(name)}`) ||
    null
  );
}

/**
 * Textbook references and podcast episodes for one syllabus entry, looked up by its section
 * heading (as written in the syllabus) and its bullet text. Null if the reference data doesn't have it.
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

  const textbooks = textbookRefsFor(topic.id).map(
    (r): TextbookRef => ({
      book: r.book,
      textbookSlug: slugFor(r.book),
      refType: r.refType,
      chapterNumber: r.chapterNumber,
      chapterTitle: r.chapterTitle,
      bookPageStart: r.bookPageStart,
      bookPageEnd: r.bookPageEnd,
      pdfPageStart: r.pdfPageStart,
      note: r.note,
    }),
  );

  const byLink = new Map(podcastIndex.episodes.map((e) => [e.link, e]));
  const showNames = new Map(podcastIndex.shows.map((s) => [s.slug, s.name]));
  const podcasts = podcastRefsFor(topic.id).map((r): PodcastRef => {
    const episode = byLink.get(r.url);
    return {
      id: episode?.id ?? r.url,
      show: episode?.show ?? null,
      showName: (episode && showNames.get(episode.show)) ?? r.podcast,
      title: r.title,
      date: r.date ?? "",
      link: r.url,
      matchedTerm: r.matchedTerm,
    };
  });

  return {
    id: topic.id,
    name: topic.name,
    chapter: topic.chapter,
    category: topic.category,
    procedureLevel: topic.procedureLevel,
    syllabusSection: topic.syllabusSection,
    textbooks,
    podcasts,
  };
}
