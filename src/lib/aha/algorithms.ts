import data from "@/data/aha-algorithms.json";

/**
 * The AHA resuscitation algorithms (2025 Guidelines for CPR and ECC), as links only. The charts are
 * AHA's copyright, so none is copied into the repo or the bucket: the app shows each chart's image
 * straight from cpr.heart.org and links to AHA's PDF. To update after the next guideline release,
 * edit src/data/aha-algorithms.json from https://cpr.heart.org/en/resuscitation-science/cpr-and-ecc-guidelines/algorithms.
 */
export type AhaGroup = "Adult" | "Special circumstances" | "Pediatric" | "Neonatal";

export type AhaAlgorithm = {
  id: string;
  title: string;
  group: AhaGroup;
  /** The guideline part it comes from, e.g. "Part 9: Adult Advanced Life Support". */
  part: string;
  partUrl: string;
  /** The chart as an image on cpr.heart.org. */
  image: string;
  /** AHA's PDF of the chart. */
  pdf: string;
  /** AHA's text description of the chart (accessible version), if there is one. */
  textVersion: string | null;
  /** Syllabus topics (src/data/reference/topics.json ids) whose topic box lists it. */
  topicIds: number[];
};

export const AHA = data as {
  source: string;
  guidelines: string;
  checkedOn: string;
  algorithms: AhaAlgorithm[];
};

export const AHA_GROUPS: AhaGroup[] = ["Adult", "Special circumstances", "Pediatric", "Neonatal"];

export const AHA_ALGORITHMS = AHA.algorithms;

export const findAhaAlgorithm = (id: string | null | undefined) =>
  id ? (AHA_ALGORITHMS.find((a) => a.id === id) ?? null) : null;

export const ahaAlgorithmsForTopic = (topicId: number) => AHA_ALGORITHMS.filter((a) => a.topicIds.includes(topicId));

export const ahaHref = (id: string) => `/algorithms?alg=${encodeURIComponent(id)}`;
