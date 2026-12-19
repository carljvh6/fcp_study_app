import { requireAccess } from "@/lib/firebase/admin";
import { getAllTopicResources } from "@/lib/resources/topic-resources";

/**
 * GET /api/topics/resources/all → { topics: TopicResources[] }: every topic box at once, for
 * keeping them on a device for offline use (Offline tab). Owner or approved users.
 */
export async function GET(request: Request) {
  const denied = await requireAccess(request);
  if (denied) return denied;
  return Response.json({ topics: await getAllTopicResources() }, { headers: { "Cache-Control": "private, no-store" } });
}
