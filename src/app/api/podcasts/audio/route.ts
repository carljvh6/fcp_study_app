import { resolveEpisodeAudio } from "@/lib/podcasts/audio";

/**
 * Redirects to an episode's audio file, found in the show's RSS feed. The browser's audio
 * element follows the redirect and streams straight from the podcast host.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const show = searchParams.get("show") ?? "";
  const link = searchParams.get("link") ?? "";
  try {
    const audio = await resolveEpisodeAudio(show, link);
    if (!audio) return new Response("Audio not found for this episode", { status: 404 });
    return Response.redirect(audio, 302);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not load the podcast feed";
    return new Response(message, { status: 502 });
  }
}
