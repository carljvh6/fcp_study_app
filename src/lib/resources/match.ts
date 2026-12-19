import type { GroupKind } from "@/lib/syllabus/types";

/**
 * How a syllabus entry (section heading + bullet text + group) is matched to a topic in the
 * reference data. Shared by the server (topic-resources.ts) and the offline copy of the topic
 * boxes on the device (src/lib/offline/topic-resources.ts).
 */

/** Same normalisation as norm() in scripts/build_resources_db.py, so syllabus text matches topics. */
export function norm(text: string) {
  return text
    .normalize("NFKC")
    .replace(/’/g, "'")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Topic category for each kind of syllabus group. */
export const CATEGORY_FOR_KIND: Record<GroupKind, string> = {
  presentations: "presentation",
  "must-know": "must_know",
  "must-recognise": "must_recognise",
  procedures: "procedure",
  interpretation: "interpretation",
  other: "topic",
};

type Matchable = { syllabusSection: string; category: string; name: string };

/**
 * An index of topics by section, category and name (some tests appear twice in a section, as a
 * procedure and under interpretation), and by section and name alone: the first such topic.
 */
export function buildTopicIndex<T extends Matchable>(topics: readonly T[]) {
  const index = new Map<string, T>();
  for (const t of topics) {
    index.set(`${norm(t.syllabusSection)}|${t.category}|${norm(t.name)}`, t);
    const loose = `${norm(t.syllabusSection)}|${norm(t.name)}`;
    if (!index.has(loose)) index.set(loose, t);
  }
  return (section: string, name: string, kind?: GroupKind): T | null => {
    const category = kind && CATEGORY_FOR_KIND[kind];
    return (
      (category && index.get(`${norm(section)}|${category}|${norm(name)}`)) || index.get(`${norm(section)}|${norm(name)}`) || null
    );
  };
}
