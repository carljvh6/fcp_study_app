import matching from "@/data/podcast-matching.json";
import { norm } from "@/lib/resources/match";
import type { EpisodeTopic } from "./types";

/**
 * System tags and topic links for an episode that isn't in the index yet, by the same rules as
 * the index: the word lists come from the Python scripts (scripts/export_podcast_matching.py).
 */
const TAGS = matching.tags.map(({ tag, pattern }) => ({ tag, pattern: new RegExp(pattern, "i") }));
const ACRONYMS = new Set(matching.acronyms);
const TOPICS: { topicId: number; terms: string[]; exclude?: string[] }[] = matching.topics;

/** From the title; if that has none, up to three from the start of the show notes. */
export function tagsFor(title: string, description: string): string[] {
  const tags = TAGS.filter((t) => t.pattern.test(title)).map((t) => t.tag);
  return tags.length ? tags : TAGS.filter((t) => t.pattern.test(description)).slice(0, 3).map((t) => t.tag);
}

/** "PrEP" and "PE" are acronyms, "prep" and "all" are everyday words. */
function writtenAsAcronym(term: string, title: string) {
  return [...title.matchAll(new RegExp(`(?<![A-Za-z0-9])${term}(?![A-Za-z0-9])`, "gi"))].some(
    ([found]) => (found.match(/[A-Z]/g)?.length ?? 0) >= 2,
  );
}

/** The syllabus topics whose terms the title mentions, each with the term that matched. */
export function topicsFor(title: string): EpisodeTopic[] {
  const text = ` ${norm(title)} `;
  return TOPICS.flatMap(({ topicId, terms, exclude }) => {
    if (exclude?.some((x) => text.includes(` ${x} `))) return [];
    const term = terms.find(
      (t) =>
        (text.includes(` ${t} `) || (t.length >= 5 && text.includes(` ${t}s `))) &&
        (!ACRONYMS.has(t) || writtenAsAcronym(t, title)),
    );
    return term ? [{ topicId, matchedTerm: term }] : [];
  });
}
