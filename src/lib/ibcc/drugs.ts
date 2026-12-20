import { findIbccChapter, type IbccChapter } from "@/lib/ibcc/chapters";

/**
 * IBCC's drug chapters by WHO ATC code prefix, for the Medicines tab: a medicine links to the
 * chapters for its classes, opened in the in-app IBCC reader. Links only; no IBCC text is copied.
 * Longer prefixes are more specific; every matching prefix adds its chapters.
 */
const BY_ATC: [prefix: string, slugs: string[]][] = [
  ["C01A", ["dig"]],
  ["C01B", ["antiarrhythmic"]],
  ["C01C", ["pressors"]],
  ["C02", ["htn"]],
  ["C03", ["diurese"]],
  ["C07", ["htn"]],
  ["C08", ["htn"]],
  ["C09", ["htn"]],
  ["A02B", ["gib"]],
  ["A04", ["antiemetic"]],
  ["A06", ["constipation"]],
  ["A10A", ["glucose"]],
  ["H02", ["adrenal-crisis"]],
  ["B01AB", ["heparin", "dvt"]],
  ["B01AE", ["heparin"]],
  ["B01AX", ["heparin", "dvt"]],
  ["B01AF", ["reverse"]],
  ["B01AA", ["reverse"]],
  ["B02", ["reverse"]],
  ["B03AC", ["transfusion"]],
  ["B05", ["fluid"]],
  ["J01", ["antibiotics"]],
  ["J02", ["antifungal"]],
  ["L04", ["immunosuppression"]],
  ["M03A", ["paralysis"]],
  ["N01AX", ["pain"]],
  ["N01AH", ["pain"]],
  ["N02A", ["pain"]],
  ["N02B", ["pain"]],
  ["N03", ["sz"]],
  ["N05A", ["delirium"]],
  ["N05B", ["pain"]],
  ["N05CD", ["pain"]],
  ["N05CM", ["pain"]],
  ["N07BA", ["smoking-cessation"]],
  ["N07BC", ["buprenorphine"]],
];

/** IBCC's critical care drug handbook, the index of its drug entries. */
export const IBCC_DRUG_HANDBOOK = "drugs";

/** The IBCC drug chapters for a medicine with these ATC codes (empty if none fit). */
export function ibccChaptersForAtc(codes: (string | undefined)[]): IbccChapter[] {
  const slugs = new Set<string>();
  for (const code of codes)
    if (code) for (const [prefix, s] of BY_ATC) if (code.startsWith(prefix)) s.forEach((x) => slugs.add(x));
  return [...slugs].flatMap((s) => findIbccChapter(s) ?? []);
}
