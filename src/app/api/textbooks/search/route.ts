import { searchTextbooks } from "@/lib/textbook-search";

/** GET /api/textbooks/search?q=<words>[&book=<slug>] — pages of the textbook PDFs that match. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const result = await searchTextbooks(searchParams.get("q") ?? "", searchParams.get("book") || undefined);
  return Response.json(result, { status: result.ok ? 200 : 503 });
}
