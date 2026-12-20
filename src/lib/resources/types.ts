/** A place a syllabus topic is covered in Harrison's, Kumar & Clark or the SAASP antibiotic guide. */
export type TextbookRef = {
  book: string;
  /** Slug of the PDF in the Textbooks tab, if that book's PDF is in docs/. */
  textbookSlug: string | null;
  refType: "chapter" | "mention";
  chapterNumber: string | null;
  chapterTitle: string | null;
  bookPageStart: number | null;
  bookPageEnd: number | null;
  pdfPageStart: number | null;
  note: string | null;
};

/** A podcast episode whose title matched the topic. */
export type PodcastRef = {
  /** Same id as in the Podcasts tab, so the player can play it. */
  id: string;
  /** Show slug, as in the Podcasts tab. Null if the episode isn't in docs/podcast_topics.md. */
  show: string | null;
  showName: string;
  title: string;
  date: string;
  link: string;
  matchedTerm: string;
};

export type TopicResources = {
  /** topics.id (src/data/reference/topics.json, exported from db/fcp_resources.sqlite) */
  id: number;
  name: string;
  chapter: string;
  category: string;
  procedureLevel: string | null;
  /** Syllabus section heading the topic is under. */
  syllabusSection: string;
  textbooks: TextbookRef[];
  podcasts: PodcastRef[];
  /** IBCC chapters on this topic (src/data/ibcc-topic-links.json). Missing in copies saved before it existed. */
  ibcc?: { slug: string; title: string }[];
  /** AHA resuscitation algorithms for this topic (src/data/aha-algorithms.json). Missing in copies saved before it existed. */
  aha?: { id: string; title: string }[];
};
