import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { textbookPath } from "@/lib/textbooks";

/**
 * Streams a textbook PDF from docs/. Supports HTTP range requests so the browser's PDF viewer
 * can jump around a large book without downloading all of it first.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/textbooks/[slug]">) {
  const { slug } = await ctx.params;
  const found = await textbookPath(slug);
  if (!found) return new Response("Not found", { status: 404 });

  const size = found.book.sizeBytes;
  const headers = new Headers({
    "Content-Type": "application/pdf",
    "Accept-Ranges": "bytes",
    "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(found.book.fileName)}`,
    "Cache-Control": "private, max-age=3600",
  });

  const range = request.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(end, size - 1);
    if (start > end) {
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
    headers.set("Content-Length", String(end - start + 1));
    const stream = createReadStream(found.filePath, { start, end });
    return new Response(Readable.toWeb(stream) as ReadableStream, { status: 206, headers });
  }

  headers.set("Content-Length", String(size));
  const stream = createReadStream(found.filePath);
  return new Response(Readable.toWeb(stream) as ReadableStream, { status: 200, headers });
}
