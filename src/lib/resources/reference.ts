import "server-only";
import podcastRefsJson from "@/data/reference/podcast-refs.json";
import textbookRefsJson from "@/data/reference/textbook-refs.json";
import topicsJson from "@/data/reference/topics.json";
import type { RefBook } from "@/lib/textbooks";

/**
 * Read-only reference data: syllabus topics, textbook page references and podcast links.
 * Exported from db/fcp_resources.sqlite to src/data/reference/*.json by
 * scripts/export_reference_json.py (run by scripts/build_resources_db.py), and bundled with the
 * app, so reading it needs no database. Topic ids are topics.id, which review history keys on.
 */

export type ReferenceTopic = {
  id: number;
  name: string;
  /** System the topic falls under, e.g. "Cardiology". */
  chapter: string;
  /** presentation | must_know | must_recognise | procedure | interpretation | topic */
  category: string;
  /** For procedures: observed | supervised | independent. */
  procedureLevel: string | null;
  /** The section heading as written in the syllabus. */
  syllabusSection: string;
};

export type ReferenceTextbookRef = {
  topicId: number;
  book: string;
  refType: "chapter" | "mention";
  chapterNumber: string | null;
  chapterTitle: string | null;
  bookPageStart: number | null;
  bookPageEnd: number | null;
  pdfPageStart: number | null;
  pdfPageEnd: number | null;
  note: string | null;
};

export type ReferencePodcastRef = {
  topicId: number;
  /** Show name as written in docs/podcast_topics.md. */
  podcast: string;
  title: string;
  date: string | null;
  url: string;
  matchedTerm: string;
};

/** Every topic, in syllabus order. */
export const topics: readonly ReferenceTopic[] = topicsJson;
export const textbookRefs: readonly ReferenceTextbookRef[] = textbookRefsJson as ReferenceTextbookRef[];
export const podcastRefs: readonly ReferencePodcastRef[] = podcastRefsJson;

const topicsById = new Map(topics.map((t) => [t.id, t]));

export function getTopic(id: number): ReferenceTopic | null {
  return topicsById.get(id) ?? null;
}

function groupByTopic<T extends { topicId: number }>(items: readonly T[]) {
  const map = new Map<number, T[]>();
  for (const item of items) {
    const list = map.get(item.topicId);
    if (list) list.push(item);
    else map.set(item.topicId, [item]);
  }
  return map;
}

const textbookRefsByTopic = groupByTopic(textbookRefs);
const podcastRefsByTopic = groupByTopic(podcastRefs);

/** A topic's textbook references: by book, chapters before mentions, then by page. */
export function textbookRefsFor(topicId: number): readonly ReferenceTextbookRef[] {
  return textbookRefsByTopic.get(topicId) ?? [];
}

/** A topic's podcast episodes, newest first. */
export function podcastRefsFor(topicId: number): readonly ReferencePodcastRef[] {
  return podcastRefsByTopic.get(topicId) ?? [];
}

/**
 * The book chapter containing a PDF page, from the page maps: the narrowest chapter reference
 * whose PDF page range includes it, e.g. "Ch 16 Abdominal Pain". Null if none does.
 */
export function bookChapterFor(book: RefBook, pdfPage: number): string | null {
  let best: ReferenceTextbookRef | null = null;
  let bestSpan = Infinity;
  for (const r of textbookRefs) {
    if (r.book !== book || r.refType !== "chapter" || r.chapterTitle === null || r.pdfPageStart === null) continue;
    const end = r.pdfPageEnd ?? r.pdfPageStart;
    if (r.pdfPageStart > pdfPage || end < pdfPage) continue;
    const span = end - r.pdfPageStart;
    if (span < bestSpan) {
      best = r;
      bestSpan = span;
    }
  }
  if (!best) return null;
  return best.chapterNumber ? `Ch ${best.chapterNumber} ${best.chapterTitle}` : best.chapterTitle;
}
