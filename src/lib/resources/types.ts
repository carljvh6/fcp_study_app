export type TextbookRef = {
  book: string;
  refType: "chapter" | "mention";
  chapterNumber: string | null;
  chapterTitle: string | null;
  bookPageStart: number | null;
  bookPageEnd: number | null;
  pdfPageStart: number | null;
  note: string | null;
  /** Link into the Textbooks tab at this page, if that book's PDF is in docs/. */
  readerHref: string | null;
};

export type PodcastRef = {
  podcast: string;
  title: string;
  date: string | null;
  url: string;
  matchedTerm: string;
  /** Present when the episode is in the podcast index, so the in-app player can play it. */
  episode: { id: string; show: string; link: string; showName: string } | null;
};

export type TopicResources = {
  name: string;
  chapter: string;
  category: string;
  textbooks: TextbookRef[];
  podcasts: PodcastRef[];
};
