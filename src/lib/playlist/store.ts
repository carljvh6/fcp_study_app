import "server-only";
import { openUserDb } from "@/lib/userdb";
import type { EpisodeRef, PlayerSnapshot, PlaylistItem } from "./types";

/**
 * data/playlist.sqlite: your podcast playlist (an up-next queue), where you stopped in each
 * episode, and the episode the player last had open.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS episodes (
  episode_id TEXT PRIMARY KEY,
  show TEXT NOT NULL,
  show_name TEXT NOT NULL,
  title TEXT NOT NULL,
  link TEXT NOT NULL,
  episode_date TEXT NOT NULL,
  position_seconds REAL,      -- where you stopped; NULL or 0 if not started or finished
  duration_seconds REAL,
  finished_at TEXT,           -- when you last listened to the end
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS playlist_items (
  episode_id TEXT PRIMARY KEY REFERENCES episodes(episode_id),
  sort_key REAL NOT NULL,     -- playlist order, ascending
  added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS player_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  episode_id TEXT REFERENCES episodes(episode_id),   -- the last episode you listened to
  playback_rate REAL NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT OR IGNORE INTO player_state (id) VALUES (1);
`;

const db = () => openUserDb("playlist.sqlite", SCHEMA);

function clip(s: string, n: number) {
  return s.slice(0, n);
}

/** Save an episode's details, keeping its saved position. */
function upsertEpisode(e: EpisodeRef) {
  db()
    .prepare(
      `INSERT INTO episodes (episode_id, show, show_name, title, link, episode_date)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(episode_id) DO UPDATE SET show = excluded.show, show_name = excluded.show_name,
         title = excluded.title, link = excluded.link, episode_date = excluded.episode_date`,
    )
    .run(clip(e.id, 500), clip(e.show, 100), clip(e.showName, 200), clip(e.title, 500), clip(e.link, 1000), clip(e.date, 20));
}

type EpisodeRow = {
  episode_id: string;
  show: string;
  show_name: string;
  title: string;
  link: string;
  episode_date: string;
  position_seconds: number | null;
  duration_seconds: number | null;
};

const toRef = (r: EpisodeRow): EpisodeRef => ({
  id: r.episode_id,
  show: r.show,
  showName: r.show_name,
  title: r.title,
  link: r.link,
  date: r.episode_date,
});

export function getPlaylist(): PlaylistItem[] {
  const rows = db()
    .prepare(
      `SELECT e.*, p.added_at FROM playlist_items p JOIN episodes e USING (episode_id) ORDER BY p.sort_key`,
    )
    .all() as (EpisodeRow & { added_at: string })[];
  return rows.map((r) => ({
    ...toRef(r),
    addedAt: r.added_at,
    positionSeconds: r.position_seconds,
    durationSeconds: r.duration_seconds,
  }));
}

export function getPlayerSnapshot(): PlayerSnapshot {
  const state = db()
    .prepare(
      `SELECT s.playback_rate, e.* FROM player_state s LEFT JOIN episodes e USING (episode_id) WHERE s.id = 1`,
    )
    .get() as (EpisodeRow & { playback_rate: number }) | undefined;
  return {
    playlist: getPlaylist(),
    rate: state?.playback_rate ?? 1,
    last: state?.episode_id
      ? { episode: toRef(state), positionSeconds: state.position_seconds ?? 0, durationSeconds: state.duration_seconds }
      : null,
  };
}

/** Add an episode to the start or end of the playlist. Already in it: it moves there. */
export function addToPlaylist(episode: EpisodeRef, at: "start" | "end") {
  const d = db();
  d.transaction(() => {
    upsertEpisode(episode);
    const { lo, hi } = d.prepare("SELECT min(sort_key) AS lo, max(sort_key) AS hi FROM playlist_items").get() as {
      lo: number | null;
      hi: number | null;
    };
    const key = at === "start" ? (lo ?? 0) - 1 : (hi ?? 0) + 1;
    d.prepare(
      `INSERT INTO playlist_items (episode_id, sort_key) VALUES (?, ?)
       ON CONFLICT(episode_id) DO UPDATE SET sort_key = excluded.sort_key`,
    ).run(episode.id, key);
  })();
}

export function removeFromPlaylist(episodeId: string) {
  db().prepare("DELETE FROM playlist_items WHERE episode_id = ?").run(episodeId);
}

export function clearPlaylist() {
  db().prepare("DELETE FROM playlist_items").run();
}

/** Move an episode one place up or down, or to the start or end. */
export function moveInPlaylist(episodeId: string, to: "up" | "down" | "start" | "end") {
  const d = db();
  d.transaction(() => {
    const ids = (d.prepare("SELECT episode_id FROM playlist_items ORDER BY sort_key").all() as { episode_id: string }[]).map(
      (r) => r.episode_id,
    );
    const from = ids.indexOf(episodeId);
    if (from < 0) return;
    ids.splice(from, 1);
    const index = to === "start" ? 0 : to === "end" ? ids.length : to === "up" ? Math.max(0, from - 1) : Math.min(ids.length, from + 1);
    ids.splice(index, 0, episodeId);
    const update = d.prepare("UPDATE playlist_items SET sort_key = ? WHERE episode_id = ?");
    ids.forEach((id, i) => update.run(i + 1, id));
  })();
}

/**
 * Save where you are in an episode, and make it the player's last episode. finished: you got to
 * the end, so the next listen starts from the beginning.
 */
export function saveProgress(
  episode: EpisodeRef,
  positionSeconds: number,
  durationSeconds: number | null,
  finished = false,
) {
  const d = db();
  d.transaction(() => {
    upsertEpisode(episode);
    d.prepare(
      `UPDATE episodes SET position_seconds = ?, duration_seconds = coalesce(?, duration_seconds),
         finished_at = CASE WHEN ? THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE finished_at END,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE episode_id = ?`,
    ).run(finished ? 0 : Math.max(0, positionSeconds), durationSeconds, finished ? 1 : 0, episode.id);
    d.prepare(
      `UPDATE player_state SET episode_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = 1`,
    ).run(episode.id);
  })();
}

/** Positions saved before they moved to SQLite (localStorage). Only fills gaps. */
export function importPositions(positions: { episode: EpisodeRef; seconds: number }[]) {
  const d = db();
  const update = d.prepare(
    "UPDATE episodes SET position_seconds = ? WHERE episode_id = ? AND coalesce(position_seconds, 0) = 0",
  );
  d.transaction(() => {
    for (const { episode, seconds } of positions) {
      if (!(seconds > 0)) continue;
      upsertEpisode(episode);
      update.run(seconds, episode.id);
    }
  })();
}

export function getPosition(episodeId: string): number {
  const row = db().prepare("SELECT position_seconds FROM episodes WHERE episode_id = ?").get(episodeId) as
    | { position_seconds: number | null }
    | undefined;
  return row?.position_seconds ?? 0;
}

/** The player was closed: no last episode to bring back. */
export function clearLastEpisode() {
  db().prepare("UPDATE player_state SET episode_id = NULL WHERE id = 1").run();
}

export function setPlaybackRate(rate: number) {
  db().prepare("UPDATE player_state SET playback_rate = ? WHERE id = 1").run(rate);
}
