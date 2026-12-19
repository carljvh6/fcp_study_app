import { requireAccess } from "@/lib/firebase/admin";
import { resolveEpisodeAudio } from "@/lib/podcasts/audio";

const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) FCPStudyBuddy/1.0";

/**
 * GET /api/podcasts/audio/file?show=&link= → the episode's audio file itself, streamed through the
 * server. Used only to download an episode to the device when the podcast host doesn't allow the
 * browser to fetch it directly (no CORS). Only episodes in the podcast index (no other URLs).
 * Owner or approved users.
 */
export async function GET(request: Request) {
  const denied = await requireAccess(request);
  if (denied) return denied;
  const { searchParams } = new URL(request.url);
  let audio: string | null;
  try {
    audio = await resolveEpisodeAudio(searchParams.get("show") ?? "", searchParams.get("link") ?? "");
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Could not load the podcast feed." }, { status: 502 });
  }
  if (!audio) return Response.json({ error: "Audio not found for this episode." }, { status: 404 });
  const upstream = await fetch(audio, { headers: { "User-Agent": USER_AGENT }, redirect: "follow", cache: "no-store", signal: request.signal }).catch(
    () => null,
  );
  if (!upstream?.ok || !upstream.body) {
    return Response.json({ error: `The podcast host answered ${upstream?.status ?? "nothing"}.` }, { status: 502 });
  }
  const headers = new Headers({
    "Content-Type": upstream.headers.get("Content-Type")?.startsWith("audio/") ? upstream.headers.get("Content-Type")! : "audio/mpeg",
    "Cache-Control": "private, no-store",
  });
  const length = upstream.headers.get("Content-Length");
  if (length && !upstream.headers.get("Content-Encoding")) headers.set("Content-Length", length);
  return new Response(upstream.body, { headers });
}
