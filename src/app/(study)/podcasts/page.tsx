import type { Metadata } from "next";
import { PodcastBrowser } from "@/components/podcasts/PodcastBrowser";
import { podcastIndex } from "@/lib/podcasts/index";
import { topics } from "@/lib/resources/reference";

export const metadata: Metadata = {
  title: "Podcasts",
};

function listNames(names: string[]) {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names.join("");
}

export default function PodcastsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Podcasts</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Every episode of {listNames(podcastIndex.shows.map((s) => s.name))}, tagged by topic.
          Add your own syllabus topics to any episode with ＋ Topic: it then shows up in that topic&apos;s box.
          Press play to listen here. The player keeps going while you switch tabs and remembers
          where you stopped.
        </p>
      </div>
      <PodcastBrowser
        shows={podcastIndex.shows}
        episodes={podcastIndex.episodes}
        topics={topics.map(({ id, name, chapter, category }) => ({ id, name, chapter, category }))}
      />
    </div>
  );
}
