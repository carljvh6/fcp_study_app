import "server-only";
import { podcastIndex } from "@/lib/podcasts";
import { listTextbooks } from "@/lib/textbooks";
import ibccLinks from "@/data/ibcc-topic-links.json";
import { findIbccChapter } from "@/lib/ibcc/chapters";
import { ahaAlgorithmsForTopic } from "@/lib/aha/algorithms";
import type { GroupKind } from "@/lib/syllabus/types";
import { buildTopicIndex } from "./match";
import { podcastRefsFor, textbookRefsFor, topics, type ReferenceTopic } from "./reference";
import type { PodcastRef, TextbookRef, TopicResources } from "./types";

const findTopic = buildTopicIndex(topics);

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
  return topic ? resourcesFor(topic) : null;
}

/** Every topic's resources, for keeping the topic boxes on a device for offline use. */
export async function getAllTopicResources(): Promise<TopicResources[]> {
  return Promise.all(topics.map(resourcesFor));
}

async function resourcesFor(topic: ReferenceTopic): Promise<TopicResources> {
  const books = await listTextbooks();
  const slugFor = (book: string) => books.find((b) => b.refBook === book)?.slug ?? null;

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
    ibcc: ((ibccLinks as Record<string, string[]>)[String(topic.id)] ?? []).flatMap((slug) => {
      const chapter = findIbccChapter(slug);
      return chapter ? [{ slug: chapter.slug, title: chapter.title }] : [];
    }),
    aha: ahaAlgorithmsForTopic(topic.id).map(({ id, title }) => ({ id, title })),
  };
}
