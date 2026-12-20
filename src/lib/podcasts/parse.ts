import { slugify } from "@/lib/syllabus/parse";
import type { PodcastEpisode, PodcastShow } from "./types";

const ROW = /^\|\s*([^|]*?)\s*\|\s*\[(.*)\]\((https?:\/\/[^)\s]+)\)\s*\|\s*(.*?)\s*\|\s*$/;

/**
 * Parse docs/podcast_topics.md: one `## Show name` section per podcast, a `Feed: <url>` line,
 * an optional `Artwork: <url>` line, and a table of `| date | [title](link) | tags |` rows.
 */
export function parsePodcastIndex(markdown: string): { shows: PodcastShow[]; episodes: PodcastEpisode[] } {
  const shows: PodcastShow[] = [];
  const episodes: PodcastEpisode[] = [];
  let show: PodcastShow | undefined;

  for (const line of markdown.split(/\r?\n/)) {
    const heading = line.match(/^##\s+(.+?)\s*$/);
    if (heading) {
      show = { slug: slugify(heading[1].replace(/\(.*?\)/g, "")), name: heading[1], feedUrl: "", artworkUrl: "" };
      shows.push(show);
      continue;
    }
    if (!show) continue;
    const feed = line.match(/^Feed:\s*<(https?:\/\/[^>]+)>/);
    if (feed) {
      show.feedUrl = feed[1];
      continue;
    }
    const artwork = line.match(/^Artwork:\s*<(https:\/\/[^>]+)>/);
    if (artwork) {
      show.artworkUrl = artwork[1];
      continue;
    }
    const row = line.match(ROW);
    if (!row) continue;
    const [, date, rawTitle, link, rawTags] = row;
    // Tags are comma-separated and start with a capital letter, so "Nephrology, fluids & electrolytes" stays whole.
    const tags =
      rawTags === "—" ? [] : rawTags.split(/,\s*(?=[A-Z])/).map((t) => t.trim()).filter(Boolean);
    episodes.push({
      id: `${show.slug}:${link}`,
      show: show.slug,
      date,
      title: rawTitle.replace(/\\\|/g, "|"),
      link,
      tags,
    });
  }
  return { shows, episodes };
}
