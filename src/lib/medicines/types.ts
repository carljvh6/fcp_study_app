/** One product (a NAPPI code) in the SA medicine price registry. Prices are in rand, incl. VAT. */
export type MedicineProduct = {
  trade: string;
  /** The active ingredients as the registry spells them, salt included. */
  ingredients: string;
  strength: string;
  /** Registry dosage-form code: TAB, FCT, INJ... See formLabel(). */
  form: string;
  pack: string;
  /** Single Exit Price for the pack. Excludes the pharmacy's dispensing fee. */
  sep: number | null;
  unitPrice: number | null;
  /** O = originator, G = generic. */
  type: "O" | "G" | "";
  schedule: string;
  nappi: number;
  company: string;
};

/** Where a dose comes from: a source and the PDF page. */
export type DoseRef = {
  /** Source key: saasp, eml-hosp, eml-phc, esc-hf... */
  key: string;
  /** Source name, e.g. "SAASP Antibiotic Guide 2026". */
  source: string;
  page: number;
};

/** One adult dose, given once however many sections and sources repeat it. */
export type MedicineDose = {
  route: string;
  dose: string;
  /** The conditions or STG sections it is given for. */
  for: string[];
  refs: DoseRef[];
  /** A children's dosing table: [weight, dose, usual age] per weight band ("" weight: by age only). */
  bands?: [string, string, string][];
};

/**
 * count = registered products; doses = how many adult doses we have for it; childDoses = children's; classes = ids in the class list;
 * trades = its brand names without strength or form ("Augmentin", "Augmentin BD"), shortest first.
 */
export type GenericSummary = { name: string; trades: string[]; count: number; doses: number; childDoses: number; classes: number[] };

/** Free drug monographs: MSF Essential drugs pages and SAHPRA package inserts, opened on their own sites. */
export type Monographs = {
  msf: { route: string; title: string; url: string }[];
  sahpra: { title: string; url: string }[];
  /** SAHPRA's own product search for this generic, for products we couldn't match. */
  sahpraSearch: string;
};

/** A drug class: a WHO ATC class (with its code) or an everyday name such as "Beta-lactams". */
export type DrugClass = { name: string; code?: string };

const FORMS: Record<string, string> = {
  TAB: "Tablet", TABS: "Tablet", FCT: "Film-coated tablet", ECT: "Enteric-coated tablet", SRT: "Slow-release tablet",
  EFT: "Effervescent tablet", CHU: "Chewable tablet", ODT: "Orodispersible tablet", SLT: "Sublingual tablet",
  DST: "Dispersible tablet", CAP: "Capsule", CAPS: "Capsule", CAPSULES: "Capsule", SRC: "Slow-release capsule",
  INJ: "Injection", INF: "Infusion", POI: "Powder for injection", PFS: "Prefilled syringe", AMP: "Ampoule",
  VIA: "Vial", SYR: "Syrup", SUS: "Suspension", SUSP: "Suspension", SOL: "Solution", LIQ: "Liquid",
  DRP: "Drops", CRE: "Cream", CRM: "Cream", OIN: "Ointment", GEL: "Gel", LOT: "Lotion", POW: "Powder",
  GRA: "Granules", SAC: "Sachet", SUP: "Suppository", LOZ: "Lozenge", INH: "Inhaler", NEB: "Nebuliser solution",
  NAS: "Nasal spray", SPR: "Spray", EAR: "Ear drops", VAC: "Vaccine", SHA: "Shampoo", SHAMPOO: "Shampoo",
  IUD: "Intra-uterine device", IMP: "Implant", KIT: "Kit",
};

/** A readable dosage form; unfamiliar registry codes are shown as they are. */
export function formLabel(code: string) {
  return FORMS[code] ?? code;
}
