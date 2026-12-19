import { requireAccess } from "@/lib/firebase/admin";
import { productsFor } from "@/lib/medicines/data";

/**
 * GET /api/medicines?name=<generic> → { products: MedicineProduct[] }: every registered
 * formulation of one generic, with trade name, form, pack and Single Exit Price. Owner or
 * approved users.
 */
export async function GET(request: Request) {
  const denied = await requireAccess(request);
  if (denied) return denied;
  const name = new URL(request.url).searchParams.get("name") ?? "";
  const products = productsFor(name);
  if (!products) return Response.json({ error: "No such generic in the registry." }, { status: 404 });
  return Response.json({ products }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
