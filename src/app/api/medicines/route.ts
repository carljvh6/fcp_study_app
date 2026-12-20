import { requireAccess } from "@/lib/firebase/admin";
import { childDosesFor, dosesFor, monographsFor, productsFor } from "@/lib/medicines/data";

/**
 * GET /api/medicines?name=<generic> → { products, doses, childDoses, monographs }:
 * every registered formulation of one generic (trade name, form, pack, Single Exit Price) and its
 * adult and children's doses with their sources, and links to its free MSF and SAHPRA monographs. Owner or approved users.
 */
export async function GET(request: Request) {
  const denied = await requireAccess(request);
  if (denied) return denied;
  const name = new URL(request.url).searchParams.get("name") ?? "";
  const products = productsFor(name);
  if (!products) return Response.json({ error: "No such generic in the registry." }, { status: 404 });
  return Response.json({ products, doses: dosesFor(name), childDoses: childDosesFor(name), monographs: monographsFor(name) }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
