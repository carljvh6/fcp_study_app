import { saveUpload } from "@/lib/uploads/store";
import { MAX_UPLOAD_BYTES } from "@/lib/uploads/types";

/**
 * POST /api/uploads (multipart form): file, title, notes, topicIds (JSON array of topics.id),
 * containsPii ("1" or "0"), source ("file" or "camera"). Returns { id }.
 *
 * A route handler, not a server action: server actions cap request bodies at 1 MB by default, and
 * photos and PDFs are bigger than that.
 */
export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Expected a form upload." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return Response.json({ error: "Choose a file or take a photo." }, { status: 400 });
  if (file.size > MAX_UPLOAD_BYTES) {
    return Response.json({ error: `That file is over ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.` }, { status: 413 });
  }
  let topicIds: number[];
  try {
    topicIds = (JSON.parse(String(form.get("topicIds") ?? "[]")) as unknown[]).filter((n): n is number => Number.isInteger(n));
  } catch {
    topicIds = [];
  }
  if (topicIds.length === 0) return Response.json({ error: "Pick at least one topic." }, { status: 400 });
  const containsPii = form.get("containsPii");
  if (containsPii !== "1" && containsPii !== "0") {
    return Response.json({ error: "Say whether it contains PII." }, { status: 400 });
  }
  const title = String(form.get("title") ?? "").trim() || file.name;
  const notes = String(form.get("notes") ?? "").trim() || null;
  const source = form.get("source") === "camera" ? "camera" : "file";

  try {
    const id = await saveUpload({ file, title, notes, containsPii: containsPii === "1", source, topicIds });
    return Response.json({ id });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't save it." }, { status: 500 });
  }
}
