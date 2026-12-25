import "server-only";
import { parseFeed, type Feed } from "./feed";
import { podcastIndex } from "./index";
import { findNewEpisodeAudio } from "./refresh";
import { normaliseLink, normaliseTitle } from "./same-episode";
import type { PodcastShow } from "./types";

const FEED_TTL_MS = 6 * 60 * 60 * 1000;
const FEED_TIMEOUT_MS = 25_000;
// Some podcast sites refuse requests without a browser-like user agent.
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) FCPStudyBuddy/1.0";

// Mirror feeds tried when a show's own feed refuses the server or doesn't list the episode.
// CardioNerds' WordPress feed returns 403 to cloud servers (seen 2026-12-19); its host,
// Blubrry, publishes the same episodes with the same audio files.
const MIRROR_FEEDS: Record<string, string[]> = {
  cardionerds: ["https://feeds.blubrry.com/feeds/cardionerds.xml"],
};

const feedCache = new Map<string, { at: number; feed: Promise<Feed> }>();

/** A show's feeds, best first. */
export function feedUrlsFor(show: PodcastShow): string[] {
  return [show.feedUrl, ...(MIRROR_FEEDS[show.slug] ?? [])].filter(Boolean);
}

/** A feed, from memory if it was read less than maxAgeMs ago. */
export function loadFeed(feedUrl: string, maxAgeMs = FEED_TTL_MS): Promise<Feed> {
  const cached = feedCache.get(feedUrl);
  if (cached && Date.now() - cached.at < maxAgeMs) return cached.feed;
  const feed = fetch(feedUrl, {
    headers: { "User-Agent": USER_AGENT },
    cache: "no-store",
    signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
  })
    .then((res) => {
      if (!res.ok) throw new Error(`Feed returned ${res.status}`);
      return res.text();
    })
    .then(parseFeed);
  const entry = { at: Date.now(), feed };
  feedCache.set(feedUrl, entry);
  // Retry next time instead of caching a failure.
  feed.catch(() => feedCache.get(feedUrl) === entry && feedCache.delete(feedUrl));
  return feed;
}

/** An item's audio, by its link, else its title. */
function audioIn(feed: Feed, link: string, title: string) {
  const withAudio = feed.items.filter((i) => i.audio);
  return (
    withAudio.find((i) => normaliseLink(i.link) === normaliseLink(link)) ??
    withAudio.find((i) => normaliseTitle(i.title) === normaliseTitle(title))
  )?.audio;
}

/**
 * Find the audio file for an episode in the index, or a newer one in its show's feed. Returns null
 * for anything else (so this can't be used to fetch arbitrary URLs) or if its audio can't be found.
 */
export async function resolveEpisodeAudio(showSlug: string, link: string): Promise<string | null> {
  const episode = podcastIndex.episodes.find((e) => e.show === showSlug && e.link === link);
  const show = podcastIndex.shows.find((s) => s.slug === showSlug);
  if (!show) return null;
  if (!episode) return findNewEpisodeAudio(show, link);

  // Audioboom (The Curbsiders) serves every post's audio at /posts/<id>.mp3, which also
  // covers the older episodes that have dropped out of the 500-item RSS feed.
  const audioboomId = link.match(/^https:\/\/audioboom\.com\/posts\/(\d+)/)?.[1];
  if (audioboomId) return `https://audioboom.com/posts/${audioboomId}.mp3`;

  let firstError: unknown = null;
  for (const feedUrl of feedUrlsFor(show)) {
    try {
      const feed = await loadFeed(feedUrl);
      const audio = audioIn(feed, link, episode.title);
      if (audio) return audio;
    } catch (err) {
      firstError ??= err;
    }
  }
  // Every feed that loaded lacked the episode: report a failed feed if there was one.
  if (firstError) throw firstError;
  return null;
}

/**
 * The show's cover art: the index's Artwork line if it has one, else the image its feed names.
 * Null for a show that isn't in the index (so this can't be used to fetch arbitrary URLs).
 */
export async function resolveShowArtwork(showSlug: string): Promise<string | null> {
  const show = podcastIndex.shows.find((s) => s.slug === showSlug);
  if (!show) return null;
  if (show.artworkUrl) return show.artworkUrl;
  for (const feedUrl of feedUrlsFor(show)) {
    const feed = await loadFeed(feedUrl).catch(() => null);
    if (feed?.artwork) return feed.artwork;
  }
  return null;
}
