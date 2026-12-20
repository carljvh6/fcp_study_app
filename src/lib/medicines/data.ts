import "server-only";
import atcNames from "@/data/atc-names.json";
import doseData from "@/data/medicine-doses.json";
import monographData from "@/data/monograph-links.json";
import registry from "@/data/medicine-prices.json";
import { COMMON_CLASSES } from "./classes";
import type { DrugClass, GenericSummary, MedicineDose, MedicineProduct, Monographs } from "./types";

/**
 * The SA Database of Medicine Prices (Single Exit Price registry), built into
 * src/data/medicine-prices.json by scripts/build_medicine_prices.py. Products are grouped by
 * generic name (active ingredients without their salt, e.g. "Amlodipine" for besilate and
 * besylate). Rebuild it when the Health department publishes a new file.
 *
 * Doses come from src/data/medicine-doses.json (scripts/build_medicine_doses.py): the SAASP
 * antibiotic guide, the SA STGs/EML and key guidelines, each with its source and page; children's
 * doses from the Paediatric Hospital and PHC STGs/EML, with the PHC weight-band dosing tables.
 * Generics that have doses but no registered product (e.g. colistin) are listed too, with count 0.
 *
 * Classes: each generic's WHO ATC codes (levels 2–4, names in src/data/atc-names.json from
 * scripts/fetch_atc_names.py) plus the everyday class names in ./classes.ts.
 */

type Row = [string, string, string, string, string, number | null, number | null, string, string, number, string];

const generics = registry.generics as unknown as { name: string; atc: string[]; products: Row[] }[];
const byName = new Map(generics.map((g) => [g.name.toLowerCase(), g]));

export const medicineSource = {
  name: registry.source,
  url: registry.sourceUrl,
  file: registry.file,
  published: registry.published,
};

type DoseRow = [string, string, string[], [string, number][], [string, string, string][]?];
const doseSources = doseData.sources as Record<string, string>;
const byLowerName = (table: unknown) =>
  new Map(Object.entries(table as Record<string, DoseRow[]>).map(([name, rows]) => [name.toLowerCase(), { name, rows }]));
const dosesByName = byLowerName(doseData.doses);
const childDosesByName = byLowerName(doseData.childDoses);

const atc = atcNames as Record<string, string>;
/** WHO names at levels 2 and 3 are in capitals: "BETA-LACTAM ANTIBACTERIALS, PENICILLINS". */
const sentenceCase = (s: string) => (s === s.toUpperCase() ? s[0] + s.slice(1).toLowerCase() : s);

export const drugClasses: DrugClass[] = [];
const classIds = new Map<string, number>();
function classId(name: string, code?: string) {
  const key = name.toLowerCase();
  let id = classIds.get(key);
  if (id === undefined) {
    id = drugClasses.push({ name, code }) - 1;
    classIds.set(key, id);
  }
  return id;
}

function classesOf(name: string, codes: string[]): number[] {
  const ids = new Set<number>();
  for (const code of codes) {
    for (const len of [3, 4, 5]) {
      const level = code.slice(0, len);
      if (atc[level]) ids.add(classId(sentenceCase(atc[level]), level));
    }
  }
  for (const c of COMMON_CLASSES) {
    if (codes.some((code) => c.atc.some((p) => code.startsWith(p))) || c.generics?.includes(name.toLowerCase())) {
      ids.add(classId(c.name));
    }
  }
  return [...ids];
}

const FORM_WORDS = /\b(tablets?|tabets|tabs?|capsules?|caps|suspension|syrup|injection|infusion|solution|cream|ointment|drops|sachets?|granules|powder|iv|im|vials?|ampoules?)\b/gi;
/** Trade name without its strength and form: "AMLOVASC TABLETS 10 mg" -> "Amlovasc". */
function brand(trade: string) {
  let b = trade.split(/\s+(?=[\d,.]*\d)/)[0].replace(FORM_WORDS, "").replace(/\s+/g, " ").trim();
  if (!b) b = trade.trim();
  if (b === b.toUpperCase() && /[A-Z]{3}/.test(b)) b = b.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());
  return b;
}
/** Each generic's brand names, deduplicated and shortest first, for searching by trade name. */
function brandsOf(products: Row[]) {
  const seen = new Map<string, string>();
  for (const p of products) {
    const b = brand(p[0]);
    if (b.toLowerCase() !== b.toUpperCase() && !seen.has(b.toLowerCase())) seen.set(b.toLowerCase(), b);
  }
  return [...seen.values()].sort((a, b) => a.length - b.length || a.localeCompare(b));
}

export const genericList: GenericSummary[] = [
  ...generics.map((g) => ({
    name: g.name,
    trades: brandsOf(g.products),
    count: g.products.length,
    doses: dosesByName.get(g.name.toLowerCase())?.rows.length ?? 0,
    childDoses: childDosesByName.get(g.name.toLowerCase())?.rows.length ?? 0,
    classes: classesOf(g.name, g.atc ?? []),
  })),
  ...[...new Set([...dosesByName.keys(), ...childDosesByName.keys()])]
    .filter((key) => !byName.has(key))
    .map((key) => ({
      name: (dosesByName.get(key) ?? childDosesByName.get(key))!.name,
      trades: [],
      count: 0,
      doses: dosesByName.get(key)?.rows.length ?? 0,
      childDoses: childDosesByName.get(key)?.rows.length ?? 0,
      classes: [],
    })),
].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));

const toDose = ([route, dose, forWhat, refs, bands]: DoseRow): MedicineDose => ({
  route,
  dose,
  for: forWhat,
  refs: refs.map(([key, page]) => ({ key, source: doseSources[key] ?? key, page })),
  ...(bands ? { bands } : {}),
});

export function dosesFor(name: string): MedicineDose[] {
  return (dosesByName.get(name.toLowerCase())?.rows ?? []).map(toDose);
}

export function childDosesFor(name: string): MedicineDose[] {
  return (childDosesByName.get(name.toLowerCase())?.rows ?? []).map(toDose);
}

export function productsFor(name: string): MedicineProduct[] | null {
  const g = byName.get(name.toLowerCase());
  if (!g) return dosesByName.has(name.toLowerCase()) || childDosesByName.has(name.toLowerCase()) ? [] : null;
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

/**
 * Free monographs for a generic, in place of the (paid) SA Medicines Formulary: MSF Essential drugs
 * pages and SAHPRA MedsInfo products (each with its package insert). Built by
 * scripts/fetch_monograph_links.py; only names and links are stored, the pages open on MSF's and SAHPRA's sites.
 */
const msfByName = new Map(Object.entries(monographData.msf).map(([k, v]) => [k.toLowerCase(), v as [string, string, string][]]));
const sahpraByName = new Map(Object.entries(monographData.sahpra).map(([k, v]) => [k.toLowerCase(), v as [string, string][]]));

export function monographsFor(name: string): Monographs {
  const key = name.toLowerCase();
  return {
    msf: (msfByName.get(key) ?? []).map(([route, title, url]) => ({ route, title, url })),
    sahpra: (sahpraByName.get(key) ?? []).map(([title, id]) => ({ title, url: `https://medsinfo.sahpra.org.za/medicine/${encodeURIComponent(id)}` })),
    sahpraSearch: `https://medsinfo.sahpra.org.za/search/${encodeURIComponent(name.split(/[\s+,(]/)[0])}?type=rx`,
  };
}
