import { getTopicResources } from "@/lib/resources/db";

/** GET /api/topics/resources?section=<syllabus heading>&name=<bullet text> */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const section = searchParams.get("section") ?? "";
  const name = searchParams.get("name") ?? "";
  try {
    const resources = await getTopicResources(section, name);
    if (!resources) return Response.json({ error: "This topic isn't in the resources database." }, { status: 404 });
    return Response.json(resources);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not read the resources database.";
    return Response.json({ error: message }, { status: 500 });
  }
}
