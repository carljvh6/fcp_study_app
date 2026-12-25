export type PodcastShow = {
  slug: string;
  name: string;
  feedUrl: string;
  /** The show's cover art (from its feed), hotlinked from the podcast host. Empty if unknown. */
  artworkUrl: string;
};

export type PodcastEpisode = {
  /** Stable id: show slug + episode page URL. */
  id: string;
  show: string;
  date: string;
  title: string;
  link: string;
  tags: string[];
};

export type EpisodeTopic = { topicId: number; matchedTerm: string };

/** An episode found by the Refresh button: in the show's feed, but not in the index yet. */
export type NewEpisode = PodcastEpisode & { showName: string; topics: EpisodeTopic[] };

/** What POST /api/podcasts/refresh answers, for each show. */
export type ShowRefresh = { show: string; name: string } & ({ episodes: NewEpisode[] } | { error: string });

/** The app's API URL that looks the episode's audio file up in the show's RSS feed ({ url }). */
export function audioLookupUrl(episode: Pick<PodcastEpisode, "show" | "link">) {
  return `/api/podcasts/audio?show=${encodeURIComponent(episode.show)}&link=${encodeURIComponent(episode.link)}`;
}
