import { signedIn } from "@/lib/firebase/admin";
import { isAdminOf, isOwner, mailRecords, records, setMail, setOn, status } from "@/lib/backup/server";

/** POST /api/backup: a firm's backup, for its admins (Ward Management → Firms). Setting up the address it's sent from is for the app's owner. */
export async function POST(request: Request) {
  const user = await signedIn(request);
  if (user instanceof Response) return user;
  const body = (await request.json().catch(() => null)) as { action?: string; firm?: unknown; user?: unknown; pass?: unknown } | null;
  try {
    if (body?.action === "mail") {
      if (!isOwner(user)) return Response.json({ error: "Only the app's owner can do this." }, { status: 403 });
      if (typeof body.user !== "string" || typeof body.pass !== "string" || !/^[^\s@]+@[^\s@]+$/.test(body.user.trim()) || !body.pass.trim() || body.pass.length > 200)
        return Response.json({ error: "Fill in the Gmail address and its app password." }, { status: 400 });
      try {
        await setMail(body.user, body.pass);
      } catch (err) {
        const code = (err as { code?: string }).code;
        console.warn("Backup: Gmail didn't accept the address:", code);
        return Response.json({ error: code === "EAUTH" ? "Gmail didn't accept that address and app password." : "Gmail couldn't be reached. Try again later." }, { status: 502 });
      }
      return Response.json({});
    }

    const firm = body?.firm;
    if (typeof firm !== "string" || !/^[\w-]{1,100}$/.test(firm)) return Response.json({ error: "Which firm?" }, { status: 400 });
    if (!(await isAdminOf(user, firm))) return Response.json({ error: "Only an admin of the firm can do this." }, { status: 403 });
    switch (body?.action) {
      case "status":
        return Response.json(await status(firm));
      case "on":
      case "off":
        await setOn(firm, body.action === "on");
        return Response.json({});
      case "download": {
        const made = await records(firm);
        if (!made) return Response.json({ error: "That firm is gone." }, { status: 404 });
        return new Response(new Uint8Array(made.file), {
          headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(made.name)}`, "Cache-Control": "no-store" },
        });
      }
      case "send": {
        if (!user.email || !user.email_verified) return Response.json({ error: "Your account has no email address." }, { status: 400 });
        const made = await records(firm);
        if (made && (await mailRecords(made, [user.email]))) return Response.json({});
        return Response.json({ error: "Sending email isn't set up yet." }, { status: 409 });
      }
      default:
        return Response.json({ error: "Unknown action." }, { status: 400 });
    }
  } catch (err) {
    console.error("Backup:", err instanceof Error ? err.message : err);
    return Response.json({ error: "That didn't work. Try again later." }, { status: 503 });
  }
}
