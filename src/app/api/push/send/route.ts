import { signedIn } from "@/lib/firebase/admin";
import { handle } from "@/lib/push/server";
import type { PushEvent } from "@/lib/push/types";

const MAX_EVENTS = 20;

const isId = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 320 && !value.includes("/");

/** Only what has the right shape: the ids end up in database paths. */
function valid(event: unknown): event is PushEvent {
  const e = event as Record<string, unknown> | null;
  if (!e || (!isId(e.list) && !isId(e.firm))) return false;
  if ("person" in e) return isId(e.person);
  if (isId(e.list)) return !!e.items && typeof e.items === "object" && Object.entries(e.items).every(([id, what]) => isId(id) && (what === "added" || what === "changed"));
  return Array.isArray(e.work) && e.work.every((w) => isId(w?.patient) && isId(w?.id));
}

/** POST /api/push/send { events }: what you just did in a group or firm, for a push to the others in it. The server checks it all (src/lib/push/server.ts). */
export async function POST(request: Request) {
  const user = await signedIn(request);
  if (user instanceof Response) return user;
  const body = (await request.json().catch(() => null)) as { events?: unknown } | null;
  if (!Array.isArray(body?.events) || body.events.length > MAX_EVENTS || !body.events.every(valid)) return Response.json({ error: "Not a list of events." }, { status: 400 });
  const results = await Promise.allSettled(body.events.map((event) => handle(user, event)));
  const failed = results.flatMap((r) => (r.status === "rejected" ? [r.reason as unknown] : []));
  if (failed.length === 0) return Response.json({});
  console.error("Push notifications:", failed);
  return Response.json({ error: "Not everything could be sent." }, { status: 503 });
}
