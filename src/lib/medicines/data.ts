import "server-only";
import registry from "@/data/medicine-prices.json";
import type { GenericSummary, MedicineProduct } from "./types";

/**
 * The SA Database of Medicine Prices (Single Exit Price registry), built into
 * src/data/medicine-prices.json by scripts/build_medicine_prices.py. Products are grouped by
 * generic name (active ingredients without their salt, e.g. "Amlodipine" for besilate and
 * besylate). Rebuild it when the Health department publishes a new file.
 */

type Row = [string, string, string, string, string, number | null, number | null, string, string, number, string];

const generics = registry.generics as unknown as { name: string; products: Row[] }[];
const byName = new Map(generics.map((g) => [g.name.toLowerCase(), g]));

export const medicineSource = {
  name: registry.source,
  url: registry.sourceUrl,
  file: registry.file,
  published: registry.published,
};

export const genericList: GenericSummary[] = generics.map((g) => ({ name: g.name, count: g.products.length }));

export function productsFor(name: string): MedicineProduct[] | null {
  const g = byName.get(name.toLowerCase());
  if (!g) return null;
  return g.products.map(([trade, ingredients, strength, form, pack, sep, unitPrice, type, schedule, nappi, company]) => ({
    trade,
    ingredients,
    strength,
    form,
    pack,
    sep,
    unitPrice,
    type: type === "O" || type === "G" ? type : "",
    schedule,
    nappi,
    company,
  }));
}
