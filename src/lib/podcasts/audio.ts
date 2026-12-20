import "server-only";
import { podcastIndex } from "./index";

const FEED_TTL_MS = 6 * 60 * 60 * 1000;
// Some podcast sites refuse requests without a browser-like user agent.
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) FCPStudyBuddy/1.0";

// Mirror feeds tried when a show's own feed refuses the server or doesn't list the episode.
// CardioNerds' WordPress feed returns 403 to cloud servers (seen 2026-12-19); its host,
// Blubrry, publishes the same episodes with the same audio files.
const MIRROR_FEEDS: Record<string, string[]> = {
  cardionerds: ["https://feeds.blubrry.com/feeds/cardionerds.xml"],
};

type FeedAudio = { byLink: Map<string, string>; byTitle: Map<string, string>; artwork: string | null };
const feedCache = new Map<string, { at: number; audio: Promise<FeedAudio> }>();

function normaliseLink(url: string) {
  return url.trim().replace(/^http:/, "https:").replace(/\/+$/, "").toLowerCase();
}

function normaliseTitle(title: string) {
  return decodeEntities(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function decodeEntities(s: string) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Pull each <item>'s link, title and enclosure URL, and the show's cover art, out of an RSS feed. */
export function parseFeedAudio(xml: string): FeedAudio {
  // The show's own art comes before the first <item> (each item can have its own <itunes:image>).
  const channel = xml.split(/<item\b/)[0];
  const art =
    channel.match(/<itunes:image\b[^>]*\bhref=["']([^"']+)["']/i)?.[1] ??
    channel.match(/<image\b[^>]*>[\s\S]*?<url>([\s\S]*?)<\/url>/i)?.[1];
  const artwork = art ? decodeEntities(art).trim().replace(/^http:/, "https:") : null;
  const byLink = new Map<string, string>();
  const byTitle = new Map<string, string>();
  for (const [, item] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)) {
    const enclosure = item.match(/<enclosure\b[^>]*\burl=["']([^"']+)["']/i)?.[1];
    if (!enclosure) continue;
    const url = decodeEntities(enclosure);
    const link = item.match(/<link>([\s\S]*?)<\/link>/i)?.[1];
    const title = item.match(/<title>([\s\S]*?)<\/title>/i)?.[1];
    if (link) byLink.set(normaliseLink(decodeEntities(link)), url);
    if (title) byTitle.set(normaliseTitle(title), url);
  }
  return { byLink, byTitle, artwork };
}

function loadFeed(feedUrl: string): Promise<FeedAudio> {
  const cached = feedCache.get(feedUrl);
  if (cached && Date.now() - cached.at < FEED_TTL_MS) return cached.audio;
  const audio = fetch(feedUrl, { headers: { "User-Agent": USER_AGENT }, cache: "no-store" })
    .then((res) => {
      if (!res.ok) throw new Error(`Feed returned ${res.status}`);
      return res.text();
    })
    .then(parseFeedAudio);
  feedCache.set(feedUrl, { at: Date.now(), audio });
  audio.catch(() => feedCache.delete(feedUrl)); // retry next time instead of caching a failure
  return audio;
}

/**
 * Find the audio file for an episode in the index. Returns null if the episode isn't in the
 * index (so this can't be used to fetch arbitrary URLs) or its audio can't be found.
 */
export async function resolveEpisodeAudio(showSlug: string, link: string): Promise<string | null> {
  const episode = podcastIndex.episodes.find((e) => e.show === showSlug && e.link === link);
  const show = podcastIndex.shows.find((s) => s.slug === showSlug);
  if (!episode || !show) return null;

  // Audioboom (The Curbsiders) serves every post's audio at /posts/<id>.mp3, which also
  // covers the older episodes that have dropped out of the 500-item RSS feed.
  const audioboomId = link.match(/^https:\/\/audioboom\.com\/posts\/(\d+)/)?.[1];
  if (audioboomId) return `https://audioboom.com/posts/${audioboomId}.mp3`;

  const feeds = [show.feedUrl, ...(MIRROR_FEEDS[showSlug] ?? [])].filter(Boolean);
  let firstError: unknown = null;
  for (const feedUrl of feeds) {
    try {
      const feed = await loadFeed(feedUrl);
      const audio =
        feed.byLink.get(normaliseLink(link)) ?? feed.byTitle.get(normaliseTitle(episode.title));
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
  for (const feedUrl of [show.feedUrl, ...(MIRROR_FEEDS[showSlug] ?? [])].filter(Boolean)) {
    const feed = await loadFeed(feedUrl).catch(() => null);
    if (feed?.artwork) return feed.artwork;
  }
  return null;
}
