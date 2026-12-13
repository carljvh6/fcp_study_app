import type { Metadata } from "next";
import { PlaylistView } from "@/components/podcasts/PlaylistView";

export const metadata: Metadata = {
  title: "Playlist",
};

export default function PlaylistPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Podcast playlist</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Your up-next queue. Add episodes with the <strong className="font-medium">⤒ start</strong> and{" "}
          <strong className="font-medium">⤓ end</strong> buttons next to any episode (Podcasts tab, a topic&apos;s box, your
          history). When an episode finishes it leaves the playlist and the next one starts. The player remembers the last
          episode and where you stopped in every episode. Saved in <code className="text-xs">data/playlist.sqlite</code>.
        </p>
      </div>
      <PlaylistView />
    </div>
  );
}
