import { open } from "node:fs/promises";
import { textbookPath } from "@/lib/textbooks";

const CHUNK = 256 * 1024;

/**
 * Reads bytes start..end (inclusive) of a file as a web stream, one chunk per pull.
 * Built by hand instead of Readable.toWeb(createReadStream()) because on Node 20 that throws an
 * uncaught "Invalid state: Controller is already closed" when the browser's PDF viewer cancels a
 * request part-way, which it does all the time while you scroll.
 */
function fileStream(filePath: string, start: number, end: number): ReadableStream<Uint8Array> {
  let position = start;
  const handle = open(filePath, "r");
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const file = await handle;
      const length = Math.min(CHUNK, end - position + 1);
      if (length <= 0) {
        await file.close();
        controller.close();
        return;
      }
      const buffer = new Uint8Array(length);
      const { bytesRead } = await file.read(buffer, 0, length, position);
      if (bytesRead === 0) {
        await file.close();
        controller.close();
        return;
      }
      position += bytesRead;
      controller.enqueue(bytesRead === length ? buffer : buffer.subarray(0, bytesRead));
    },
    async cancel() {
      await (await handle).close().catch(() => {});
    },
  });
}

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
    return new Response(fileStream(found.filePath, start, end), { status: 206, headers });
  }

  headers.set("Content-Length", String(size));
  return new Response(fileStream(found.filePath, 0, size - 1), { status: 200, headers });
}
