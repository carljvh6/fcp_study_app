/** One bullet in the syllabus, with any nested bullets under it. */
export type SyllabusItem = {
  text: string;
  children: string[];
};

/** A list of items, optionally under an italic sub-heading (e.g. "can perform independently"). */
export type ItemBlock = {
  label?: string;
  items: SyllabusItem[];
};

export type GroupKind =
  | "presentations"
  | "must-know"
  | "must-recognise"
  | "procedures"
  | "interpretation"
  | "other";

/** A bold heading inside a topic, such as "Must know" or "Must recognise". */
export type TopicGroup = {
  kind: GroupKind;
  label: string;
  notes: string[];
  blocks: ItemBlock[];
};

/** One system or area of the Part II core syllabus, such as cardiovascular disorders. */
export type Topic = {
  slug: string;
  title: string;
  /** The heading exactly as written in the syllabus. */
  sourceTitle: string;
  /** Introductory text written under the heading, before any list. */
  notes: string[];
  groups: TopicGroup[];
};
