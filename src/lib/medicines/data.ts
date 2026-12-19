import "server-only";
import doseData from "@/data/medicine-doses.json";
import registry from "@/data/medicine-prices.json";
import type { GenericSummary, MedicineDose, MedicineProduct } from "./types";

/**
 * The SA Database of Medicine Prices (Single Exit Price registry), built into
 * src/data/medicine-prices.json by scripts/build_medicine_prices.py. Products are grouped by
 * generic name (active ingredients without their salt, e.g. "Amlodipine" for besilate and
 * besylate). Rebuild it when the Health department publishes a new file.
 *
 * Doses come from src/data/medicine-doses.json (scripts/build_medicine_doses.py): the SAASP
 * antibiotic guide, the SA STGs/EML and key guidelines, each with its source and page. Generics
 * that have doses but no registered product (e.g. colistin) are listed too, with count 0.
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

type DoseRow = [string, string, string[], [string, number][]];
const doseSources = doseData.sources as Record<string, string>;
const dosesByName = new Map(
  Object.entries(doseData.doses as unknown as Record<string, DoseRow[]>).map(([name, rows]) => [name.toLowerCase(), { name, rows }]),
);

export const genericList: GenericSummary[] = [
  ...generics.map((g) => ({ name: g.name, count: g.products.length, doses: dosesByName.get(g.name.toLowerCase())?.rows.length ?? 0 })),
  ...[...dosesByName.values()]
    .filter((d) => !byName.has(d.name.toLowerCase()))
    .map((d) => ({ name: d.name, count: 0, doses: d.rows.length })),
].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));

export function dosesFor(name: string): MedicineDose[] {
  return (dosesByName.get(name.toLowerCase())?.rows ?? []).map(([route, dose, forWhat, refs]) => ({
    route,
    dose,
    for: forWhat,
    refs: refs.map(([key, page]) => ({ key, source: doseSources[key] ?? key, page })),
  }));
}

export function productsFor(name: string): MedicineProduct[] | null {
  const g = byName.get(name.toLowerCase());
  if (!g) return dosesByName.has(name.toLowerCase()) ? [] : null;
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
