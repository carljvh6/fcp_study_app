/** GET /api/version: which build this is, for open copies of the app to see whether they're old (src/components/FreshVersion.tsx). */
export function GET() {
  return Response.json({ version: process.env.NEXT_PUBLIC_APP_VERSION }, { headers: { "Cache-Control": "no-store" } });
}
