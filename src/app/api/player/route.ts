import { podcastIndex } from "@/lib/podcasts";
import {
  clearLastEpisode,
  getPlayerSnapshot,
  getPosition,
  importPositions,
  saveProgress,
  setPlaybackRate,
} from "@/lib/playlist/store";
import { isEpisodeRef, type EpisodeRef } from "@/lib/playlist/types";

/**
 * The podcast player's saved state, in data/playlist.sqlite.
 *
 * GET /api/player: { playlist, last, rate }. GET /api/player?position=<episode id>: { positionSeconds }.
 * POST /api/player with one of:
 *   { progress: { episode, positionSeconds, durationSeconds, finished? } }  where you are
 *   { rate }                                                               playback speed
 *   { close: true }                                                        player closed
 *   { importPositions: { [episodeId]: seconds } }                          old localStorage positions
 */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("position");
  if (id !== null) return Response.json({ positionSeconds: getPosition(id) });
  return Response.json(getPlayerSnapshot());
}

const RATES = [1, 1.25, 1.5, 1.75, 2];

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "Expected JSON." }, { status: 400 });

  if (body.progress) {
    const p = body.progress as Record<string, unknown>;
    if (!isEpisodeRef(p.episode) || typeof p.positionSeconds !== "number") {
      return Response.json({ error: "Expected { episode, positionSeconds }." }, { status: 400 });
    }
    const duration = typeof p.durationSeconds === "number" && Number.isFinite(p.durationSeconds) ? p.durationSeconds : null;
    saveProgress(p.episode, p.positionSeconds, duration, p.finished === true);
  } else if (typeof body.rate === "number" && RATES.includes(body.rate)) {
    setPlaybackRate(body.rate);
  } else if (body.close === true) {
    clearLastEpisode();
  } else if (body.importPositions && typeof body.importPositions === "object") {
    const showName = new Map(podcastIndex.shows.map((s) => [s.slug, s.name]));
    const byId = new Map(podcastIndex.episodes.map((e) => [e.id, e]));
    const positions = Object.entries(body.importPositions as Record<string, unknown>).flatMap(([id, seconds]) => {
      const e = byId.get(id);
      if (!e || typeof seconds !== "number") return [];
      const episode: EpisodeRef = { id, show: e.show, showName: showName.get(e.show) ?? e.show, title: e.title, link: e.link, date: e.date };
      return [{ episode, seconds }];
    });
    importPositions(positions);
  } else {
    return Response.json({ error: "Nothing to save." }, { status: 400 });
  }
  return Response.json({ ok: true });
}
