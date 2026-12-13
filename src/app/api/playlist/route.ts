import {
  addToPlaylist,
  clearPlaylist,
  getPlaylist,
  moveInPlaylist,
  removeFromPlaylist,
} from "@/lib/playlist/store";
import { isEpisodeRef, type PlaylistAction } from "@/lib/playlist/types";

/** POST a PlaylistAction (add, remove, move, clear): returns the playlist after it. GET /api/player has it too. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as PlaylistAction | null;
  switch (body?.action) {
    case "add":
      if (!isEpisodeRef(body.episode) || !["start", "end"].includes(body.at)) break;
      addToPlaylist(body.episode, body.at);
      return Response.json({ playlist: getPlaylist() });
    case "remove":
      if (typeof body.episodeId !== "string") break;
      removeFromPlaylist(body.episodeId);
      return Response.json({ playlist: getPlaylist() });
    case "move":
      if (typeof body.episodeId !== "string" || !["up", "down", "start", "end"].includes(body.to)) break;
      moveInPlaylist(body.episodeId, body.to);
      return Response.json({ playlist: getPlaylist() });
    case "clear":
      clearPlaylist();
      return Response.json({ playlist: getPlaylist() });
  }
  return Response.json({ error: "Not a playlist action." }, { status: 400 });
}
