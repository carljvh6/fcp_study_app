import { logHistory, updateListen } from "@/lib/history/store";
import type { HistoryInput } from "@/lib/history/types";

/**
 * POST /api/history logs one thing you did: { kind: "topic" | "textbook" | "podcast", ... }.
 * Returns { id }. PATCH { id, positionSeconds } moves a podcast listen's end point forward.
 *
 * A route handler rather than a server action: the player calls it often, and server actions
 * run one at a time, so they'd hold up your other clicks.
 */
export async function POST(request: Request) {
  let body: HistoryInput;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Expected JSON." }, { status: 400 });
  }
  const valid =
    (body.kind === "topic" && Number.isInteger(body.topicId)) ||
    (body.kind === "textbook" && typeof body.bookSlug === "string") ||
    (body.kind === "podcast" &&
      [body.episodeId, body.show, body.showName, body.title, body.link, body.date].every((v) => typeof v === "string"));
  if (!valid) return Response.json({ error: "Not a history event." }, { status: 400 });
  const id = await logHistory(body);
  return Response.json({ id });
}

export async function PATCH(request: Request) {
  const body = (await request.json().catch(() => null)) as { id?: unknown; positionSeconds?: unknown } | null;
  if (!body || !Number.isInteger(body.id) || typeof body.positionSeconds !== "number") {
    return Response.json({ error: "Expected { id, positionSeconds }." }, { status: 400 });
  }
  updateListen(body.id as number, body.positionSeconds);
  return Response.json({ ok: true });
}
