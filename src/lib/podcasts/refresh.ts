import "server-only";
import { feedUrlsFor, loadFeed } from "./audio";
import { tagsFor, topicsFor } from "./classify";
import type { FeedItem } from "./feed";
import { podcastIndex } from "./index";
import { episodeMatcher, normaliseLink } from "./same-episode";
import type { NewEpisode, PodcastShow, ShowRefresh } from "./types";

/** Pressing Refresh again within this time doesn't ask the podcast hosts again. */
const REFRESH_TTL_MS = 2 * 60 * 1000;
/**
 * Only episodes from shortly before the index's latest one onwards count as new: everything older
 * was in the feed when the index was made. The margin catches ones published out of order.
 */
const OVERLAP_DAYS = 14;
const MAX_PAGES = 12;

function indexedEpisodes(show: PodcastShow) {
  return podcastIndex.episodes.filter((e) => e.show === show.slug);
}

/** A show's episodes that aren't in the index, from the first of its feeds that answers. */
async function newItems(show: PodcastShow, maxAgeMs?: number): Promise<FeedItem[]> {
  const indexed = indexedEpisodes(show);
  const latest = indexed.reduce((max, e) => (e.date > max ? e.date : max), "");
  const since = latest ? new Date(Date.parse(latest) - OVERLAP_DAYS * 86_400_000).toISOString().slice(0, 10) : "";

  let firstError: unknown = null;
  for (const feedUrl of feedUrlsFor(show)) {
    try {
      const feed = await loadFeed(feedUrl, maxAgeMs);
      if (feed.items.length === 0) throw new Error("The feed has no episodes in it");
      const items = [...feed.items];
      if (feed.isWordPress) {
        // Read on until a page reaches back to what the index already has.
        const seen = new Set(items.map((i) => i.link));
        let page = feed.items;
        for (let n = 2; n <= MAX_PAGES && page.every((i) => i.date >= since); n++) {
          const url = new URL(feedUrl);
          url.searchParams.set("paged", String(n));
          // Past the last page WordPress answers 404.
          const next = await loadFeed(url.href, maxAgeMs).catch(() => null);
          page = next?.items.filter((i) => !seen.has(i.link)) ?? [];
          if (page.length === 0) break;
          for (const i of page) seen.add(i.link);
          items.push(...page);
        }
      }
      const isIndexed = episodeMatcher(indexed);
      const found: FeedItem[] = [];
      for (const item of items) {
        if (!item.title || !item.audio || !/^https?:\/\//.test(item.link) || !item.date || item.date < since) continue;
        // Feeds repeat episodes: keep the first.
        if (isIndexed(item) || episodeMatcher(found)(item)) continue;
        found.push(item);
      }
      return found;
    } catch (err) {
      firstError ??= err;
    }
  }
  throw firstError ?? new Error("This show has no feed");
}

/** Check every show's feed for episodes that aren't in the index. One failing show doesn't stop the rest. */
export async function refreshPodcasts(): Promise<ShowRefresh[]> {
  return Promise.all(
    podcastIndex.shows.map(async (show): Promise<ShowRefresh> => {
      const { slug, name } = show;
      try {
        const items = await newItems(show, REFRESH_TTL_MS);
        return {
          show: slug,
          name,
          episodes: items.map(
            ({ title, link, date, description }): NewEpisode => ({
              id: `${slug}:${link}`,
              show: slug,
              showName: name,
              date,
              title,
              link,
              tags: tagsFor(title, description),
              topics: topicsFor(title),
            }),
          ),
        };
      } catch (err) {
        console.warn(`Podcast refresh: ${name}:`, err);
        return { show: slug, name, error: err instanceof Error ? err.message : "Couldn't read the feed." };
      }
    }),
  );
}

/** The audio file of an episode the Refresh button found. Null if it isn't in the show's feed. */
export async function findNewEpisodeAudio(show: PodcastShow, link: string): Promise<string | null> {
  const find = async (maxAgeMs?: number) =>
    (await newItems(show, maxAgeMs)).find((i) => normaliseLink(i.link) === normaliseLink(link))?.audio ?? null;
  // This server may have read the feed before the episode came out: then read it again.
  return (await find()) ?? (await find(REFRESH_TTL_MS));
}
