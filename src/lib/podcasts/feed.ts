/** Reading a podcast's RSS feed. No network and no server-only code, so it can be tested on its own. */

export type FeedItem = {
  title: string;
  /** The episode's page, or its audio file if the feed gives no page. */
  link: string;
  /** YYYY-MM-DD as the feed writes it, or "" if it can't be read. */
  date: string;
  /** The start of the show notes, as plain text. */
  description: string;
  audio: string | null;
};

export type Feed = {
  items: FeedItem[];
  artwork: string | null;
  /** WordPress feeds list only the latest few episodes; older ones are at ?paged=2, 3... */
  isWordPress: boolean;
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function codePoint(n: number) {
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
}

export function decodeEntities(s: string) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, n: string) => codePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => codePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Plain text of a feed field, which can hold escaped HTML ("&lt;p&gt;Heart &amp;amp; lung"). */
function plainText(raw: string) {
  return decodeEntities(decodeEntities(raw).replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function field(item: string, name: string) {
  return item.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"))?.[1] ?? "";
}

/** "Mon, 07 Dec 2026 05:00:00 +0000" → "2026-12-07" (the feed's own day, as in the index). */
function isoDate(pubDate: string) {
  const m = pubDate.match(/(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{4})/i);
  const month = m ? MONTHS.indexOf(m[2].toLowerCase()) + 1 : 0;
  return m && month ? `${m[3]}-${String(month).padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
}

export function parseFeed(xml: string): Feed {
  // The show's own art comes before the first <item> (each item can have its own <itunes:image>).
  const channel = xml.split(/<item\b/)[0];
  const art =
    channel.match(/<itunes:image\b[^>]*\bhref=["']([^"']+)["']/i)?.[1] ??
    channel.match(/<image\b[^>]*>[\s\S]*?<url>([\s\S]*?)<\/url>/i)?.[1];
  const items: FeedItem[] = [];
  for (const [, item] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)) {
    const enclosure = item.match(/<enclosure\b[^>]*\burl=["']([^"']+)["']/i)?.[1];
    const audio = enclosure ? decodeEntities(enclosure).trim() : null;
    const title = plainText(field(item, "title"));
    // Stray spaces and invisible marks turn up in links.
    const link = (decodeEntities(field(item, "link")) || audio || "").replace(/[\s\u200b-\u200f\u2060\ufeff]+/g, "");
    if (!title && !link) continue;
    items.push({
      title,
      link,
      date: isoDate(field(item, "pubDate")),
      description: plainText(field(item, "itunes:summary") || field(item, "description")).slice(0, 400),
      audio,
    });
  }
  return {
    items,
    artwork: art ? decodeEntities(art).trim().replace(/^http:/, "https:") : null,
    isWordPress: /wordpress/i.test(field(channel, "generator")),
  };
}
