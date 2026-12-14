import { requireAccess } from "@/lib/firebase/admin";
import { resolveEpisodeAudio } from "@/lib/podcasts/audio";

/**
 * GET /api/podcasts/audio?show=&link= → { url }: the episode's audio file, found in the show's
 * RSS feed. The player then streams straight from the podcast host. Owner or approved users.
 */
export async function GET(request: Request) {
  const denied = await requireAccess(request);
  if (denied) return denied;
  const { searchParams } = new URL(request.url);
  const show = searchParams.get("show") ?? "";
  const link = searchParams.get("link") ?? "";
  try {
    const audio = await resolveEpisodeAudio(show, link);
    if (!audio) return Response.json({ error: "Audio not found for this episode." }, { status: 404 });
    return Response.json({ url: audio }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not load the podcast feed.";
    return Response.json({ error: message }, { status: 502 });
  }
}
