import data from "@/data/ibcc-chapters.json";

/**
 * The Internet Book of Critical Care (IBCC, Josh Farkas, emcrit.org): its chapter list only, from
 * IBCC's contents page (scripts/build_ibcc_index.py writes src/data/ibcc-chapters.json). The app
 * shows each chapter's live page from emcrit.org in a frame; none of the text is copied.
 */
export type IbccChapter = { title: string; slug: string };
export type IbccGroup = { name: string; chapters: IbccChapter[] };
export type IbccHeading = { name: string; groups: IbccGroup[] };
export type IbccSystem = { name: string; headings: IbccHeading[] };

export const IBCC = data as { source: string; fetchedOn: string; systems: IbccSystem[] };

export const IBCC_TITLE = "Internet Book of Critical Care (IBCC)";

export const ibccUrl = (slug: string) => `https://emcrit.org/ibcc/${encodeURIComponent(slug)}/`;

/** Every chapter once (some are listed under more than one heading), with the system it's first under. */
export const IBCC_CHAPTERS: (IbccChapter & { system: string })[] = (() => {
  const seen = new Map<string, IbccChapter & { system: string }>();
  for (const s of IBCC.systems)
    for (const h of s.headings)
      for (const g of h.groups)
        for (const c of g.chapters) if (!seen.has(c.slug)) seen.set(c.slug, { ...c, system: s.name });
  return [...seen.values()];
})();

export const findIbccChapter = (slug: string | null | undefined) =>
  slug ? (IBCC_CHAPTERS.find((c) => c.slug === slug) ?? IBCC_CHAPTERS.find((c) => c.slug.toLowerCase() === slug.toLowerCase()) ?? null) : null;
