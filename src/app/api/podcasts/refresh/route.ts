import { requireAccess } from "@/lib/firebase/admin";
import { refreshPodcasts } from "@/lib/podcasts/refresh";

/**
 * POST /api/podcasts/refresh → { shows: ShowRefresh[] }: for each show, the episodes in its RSS feed
 * that aren't in the podcast index yet. Nothing is stored here: the browser keeps them in the
 * person's own Firestore space (src/lib/podcasts/new-episodes.ts). Anyone who can open the Podcasts tab.
 */
export async function POST(request: Request) {
  const denied = await requireAccess(request);
  if (denied) return denied;
  return Response.json({ shows: await refreshPodcasts() }, { headers: { "Cache-Control": "private, no-store" } });
}
