import { backUp } from "@/lib/backup/server";

/**
 * POST /api/backup/run: Cloud Scheduler calls this at 18:00 and twice after (README, "Daily backup").
 * It needs no sign-in: it only does today's backups that haven't been done, for the firms' own admins and the backup bucket.
 */
export async function POST() {
  try {
    const { failed } = await backUp();
    return Response.json({}, { status: failed > 0 ? 502 : 200 });
  } catch (err) {
    console.error("Backup:", err);
    return Response.json({}, { status: 503 });
  }
}
