import { requireAccess } from "@/lib/firebase/admin";
import { getTopicResources } from "@/lib/resources/topic-resources";
import type { GroupKind } from "@/lib/syllabus/types";

/** GET /api/topics/resources?section=<syllabus heading>&name=<bullet text>[&kind=<group kind>]. Owner or approved users. */
export async function GET(request: Request) {
  const denied = await requireAccess(request);
  if (denied) return denied;
  const { searchParams } = new URL(request.url);
  const section = searchParams.get("section") ?? "";
  const name = searchParams.get("name") ?? "";
  try {
    const kind = (searchParams.get("kind") || undefined) as GroupKind | undefined;
    const resources = await getTopicResources(section, name, kind);
    if (!resources) return Response.json({ error: "This topic isn't in the resources database." }, { status: 404 });
    return Response.json(resources);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not read the resources database.";
    return Response.json({ error: message }, { status: 500 });
  }
}
