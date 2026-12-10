import { topicResources } from "@/lib/resources/lookup";

/** GET /api/topic-resources?section=<syllabus heading>&name=<topic>&kind=<group kind> */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const section = searchParams.get("section") ?? "";
  const name = searchParams.get("name") ?? "";
  const kind = searchParams.get("kind") ?? "";
  const resources = await topicResources(section, name, kind);
  if (resources === undefined) {
    return Response.json(
      { error: "The resources database hasn't been built. Run: python3 scripts/build_resources_db.py" },
      { status: 503 },
    );
  }
  if (resources === null) return Response.json({ error: "Topic not found in the database" }, { status: 404 });
  return Response.json(resources);
}
