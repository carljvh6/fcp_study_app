import { resolveShowArtwork } from "@/lib/podcasts/audio";

/**
 * GET /api/podcasts/artwork?show= → redirects to the show's cover art on the podcast host. Used as
 * an <img> src for shows whose index entry has no Artwork line yet, so it can't need a sign-in
 * token; it only ever points at the public cover art of a show in the podcast index.
 */
export async function GET(request: Request) {
  const show = new URL(request.url).searchParams.get("show") ?? "";
  const artwork = await resolveShowArtwork(show).catch(() => null);
  if (!artwork) return new Response(null, { status: 404, headers: { "Cache-Control": "public, max-age=3600" } });
  return new Response(null, {
    status: 302,
    headers: { Location: artwork, "Cache-Control": "public, max-age=86400" },
  });
}
