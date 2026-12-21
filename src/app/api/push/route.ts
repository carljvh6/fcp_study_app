import { signedIn } from "@/lib/firebase/admin";
import { addDevice, choose, dropDevice, mayPush, sendTest, status, validSubscription } from "@/lib/push/server";
import { ALL_ON, type PushChoice, type PushChoices } from "@/lib/push/types";

const FAILED = "Notifications don't work on the server yet. Try again later.";

/** POST /api/push: this device's push notifications and which ones you want (Settings → Notifications). For people with Ward Management or Life Admin. */
export async function POST(request: Request) {
  const user = await signedIn(request);
  if (user instanceof Response) return user;
  const body = (await request.json().catch(() => null)) as { action?: string; endpoint?: unknown; subscription?: unknown; choices?: Partial<PushChoices> } | null;
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint : undefined;
  try {
    // Also for someone who has lost access.
    if (body?.action === "off") {
      if (endpoint) await dropDevice(user.uid, endpoint);
      return Response.json({});
    }
    if (!(await mayPush(user.uid))) return Response.json({ error: "This account has no Ward Management or Life Admin." }, { status: 403 });
    switch (body?.action) {
      case "status":
        return Response.json(await status(user.uid, endpoint));
      case "on": {
        const subscription = validSubscription(body.subscription);
        if (!subscription) return Response.json({ error: "This browser's notifications aren't supported." }, { status: 400 });
        await addDevice(user, subscription);
        return Response.json({});
      }
      case "choose": {
        const choices = Object.fromEntries((Object.keys(ALL_ON) as PushChoice[]).map((c) => [c, body.choices?.[c] !== false])) as PushChoices;
        await choose(user, choices);
        return Response.json({});
      }
      case "test":
        if (await sendTest(user.uid, endpoint)) return Response.json({});
        return Response.json({ error: "It couldn't be sent to this device. Switch it off and on again." }, { status: 502 });
      default:
        return Response.json({ error: "Unknown action." }, { status: 400 });
    }
  } catch (err) {
    console.error("Push notifications:", err);
    return Response.json({ error: FAILED }, { status: 503 });
  }
}
