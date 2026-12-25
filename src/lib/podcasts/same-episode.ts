/**
 * Telling whether two listings are the same episode. A show's feeds don't always agree on an
 * episode's address (http or https, a mirror feed, Audioboom with or without the title in the
 * link), so the same title within a few days counts too. A rerun months later is a new episode.
 */
type Listing = { link: string; title: string; date: string };

const SAME_TITLE_DAYS = 7;

export function normaliseLink(url: string) {
  const audioboom = url.match(/^https?:\/\/(?:www\.)?audioboom\.com\/posts\/(\d+)/i)?.[1];
  if (audioboom) return `audioboom:${audioboom}`;
  return url.trim().replace(/^http:/i, "https:").replace(/\/+$/, "").toLowerCase();
}

export function normaliseTitle(title: string) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Returns a check for "is this one of these episodes?". All of them should be of one show. */
export function episodeMatcher(episodes: Iterable<Listing>) {
  const links = new Set<string>();
  const dates = new Map<string, number[]>();
  for (const e of episodes) {
    links.add(normaliseLink(e.link));
    const title = normaliseTitle(e.title);
    if (title) dates.set(title, [...(dates.get(title) ?? []), Date.parse(e.date)]);
  }
  return (e: Listing) => {
    if (links.has(normaliseLink(e.link))) return true;
    const at = Date.parse(e.date);
    return (dates.get(normaliseTitle(e.title)) ?? []).some((d) => Math.abs(d - at) <= SAME_TITLE_DAYS * 86_400_000);
  };
}
