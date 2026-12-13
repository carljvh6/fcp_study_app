export type PodcastShow = {
  slug: string;
  name: string;
  feedUrl: string;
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

/** The app's API URL that looks the episode's audio file up in the show's RSS feed ({ url }). */
export function audioLookupUrl(episode: Pick<PodcastEpisode, "show" | "link">) {
  return `/api/podcasts/audio?show=${encodeURIComponent(episode.show)}&link=${encodeURIComponent(episode.link)}`;
}
