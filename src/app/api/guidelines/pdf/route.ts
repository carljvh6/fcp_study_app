import { requireOwner } from "@/lib/firebase/admin";
import { guidelines } from "@/lib/guidelines/data";
import { findGuidelinePdf, fromArticlePage } from "@/lib/guidelines/fetch-pdf";

export const maxDuration = 300;

/**
 * GET /api/guidelines/pdf?id=<guideline id>[&url=<page or PDF>] → the guideline's PDF, found and
 * downloaded by the server (see src/lib/guidelines/fetch-pdf.ts). With url, only that address is
 * tried (a direct PDF, or a page whose citation_pdf_url names it). Owner only: the browser then
 * uploads it to guidelines/<id>.pdf with the owner's sign-in. On failure: 404 { error, log }.
 */
export async function GET(request: Request) {
  const denied = await requireOwner(request);
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  const g = guidelines.find((x) => x.id === params.get("id"));
  if (!g) return Response.json({ error: "Unknown guideline id." }, { status: 400 });
  const url = params.get("url");
  if (url && !/^https?:\/\//.test(url)) return Response.json({ error: "url must be http(s)." }, { status: 400 });

  const log: string[] = [];
  const found = url ? await fromArticlePage(url, log) : await findGuidelinePdf(g, log);
  if (!found) return Response.json({ error: "No PDF found.", log }, { status: 404 });

  // Stream it in pieces (a single large response body can exceed the host's limit).
  const data = found.data;
  const CHUNK = 1024 * 1024;
  let offset = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= data.byteLength) return controller.close();
      controller.enqueue(data.subarray(offset, offset + CHUNK));
      offset += CHUNK;
    },
  });
  return new Response(body, {
    headers: { "Content-Type": "application/pdf", "Cache-Control": "no-store", "X-Pdf-Source": encodeURI(found.source) },
  });
}
