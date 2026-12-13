import { readUpload } from "@/lib/uploads/store";

// Shown in the browser. Anything else (HTML, SVG, ...) downloads instead, so an uploaded page can't run as part of the app.
const INLINE = /^(image\/(jpeg|png|webp|gif|heic|avif)|application\/pdf|text\/plain|audio\/[\w.+-]+|video\/[\w.+-]+)$/;

/** GET /api/uploads/<id>: the uploaded file. */
export async function GET(_request: Request, ctx: RouteContext<"/api/uploads/[id]">) {
  const id = Number((await ctx.params).id);
  const upload = Number.isInteger(id) ? await readUpload(id).catch(() => null) : null;
  if (!upload) return new Response("Not found", { status: 404 });
  const { row, bytes } = upload;
  const inline = INLINE.test(row.mime_type);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": inline ? row.mime_type : "application/octet-stream",
      "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(row.original_name)}`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    },
  });
}
