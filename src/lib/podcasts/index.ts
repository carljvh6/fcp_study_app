import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parsePodcastIndex } from "./parse";

export const PODCAST_INDEX_PATH = path.join(process.cwd(), "docs", "podcast_topics.md");

// The index is a file in the repo, the same for every request, so read it once.
export const podcastIndex = parsePodcastIndex(readFileSync(PODCAST_INDEX_PATH, "utf-8"));
