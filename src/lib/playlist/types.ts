/** An episode as the player and playlist know it. */
export type EpisodeRef = {
  /** The podcast index's episode id. */
  id: string;
  show: string;
  showName: string;
  title: string;
  link: string;
  date: string;
};

export type PlaylistItem = EpisodeRef & {
  addedAt: string;
  /** Where you stopped in it, if you've started it. */
  positionSeconds: number | null;
  durationSeconds: number | null;
};

export type PlayerSnapshot = {
  playlist: PlaylistItem[];
  /** The last episode you listened to, and where you were in it. */
  last: { episode: EpisodeRef; positionSeconds: number; durationSeconds: number | null } | null;
  rate: number;
};

export function isEpisodeRef(value: unknown): value is EpisodeRef {
  if (!value || typeof value !== "object") return false;
  const e = value as Record<string, unknown>;
  return ["id", "show", "showName", "title", "link", "date"].every((k) => typeof e[k] === "string");
}
