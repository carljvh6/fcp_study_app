"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { IBCC_DRUG_HANDBOOK, ibccChaptersForAtc } from "@/lib/ibcc/drugs";
import { authFetch } from "@/lib/firebase/auth-fetch";
import { fetchMedicinePopularity, recordMedicinePick, useRecentMedicines } from "@/lib/medicines/popularity";
import { formLabel, type DrugClass, type GenericSummary, type MedicineDose, type MedicineProduct, type Monographs } from "@/lib/medicines/types";

const rand = (n: number | null) =>
  n === null ? "–" : `R${n.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * The Medicines page: a searchable list of generic names on the left, and every
 * formulation of the chosen generic (trade name, strength, form, pack, prices) on the right.
 */
export function MedicineBrowser({ generics, classes }: { generics: GenericSummary[]; classes: DrugClass[] }) {
  const [query, setQuery] = useState("");
  const [dosedOnly, setDosedOnly] = useState(false);
  const [classFilter, setClassFilter] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  /** The trade name the selected generic was found by, so its products are shown first. */
  const [selectedTrade, setSelectedTrade] = useState<string | null>(null);

  const recent = useRecentMedicines();
  /** Times each generic was picked by everyone; most-picked go first in the list. */
  const [popularity, setPopularity] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    fetchMedicinePopularity()
      .then(setPopularity)
      .catch((err) => console.warn("Firestore: couldn't read which medicines are searched most:", err));
  }, []);

  const q = query.trim().toLowerCase();
  const memberCount = useMemo(() => {
    const n = new Map<number, number>();
    for (const g of generics) for (const c of g.classes) n.set(c, (n.get(c) ?? 0) + 1);
    return n;
  }, [generics]);

  // Classes whose name (or ATC code) matches the search, everyday names first.
  const matchingClasses = useMemo(() => {
    if (q.length < 3 || classFilter !== null) return [];
    return classes
      .map((c, id) => ({ ...c, id }))
      .filter((c) => c.name.toLowerCase().includes(q) || c.code?.toLowerCase() === q)
      .sort(
        (a, b) =>
          Number(!!a.code) - Number(!!b.code) ||
          (b.code?.length ?? 0) - (a.code?.length ?? 0) ||
          (memberCount.get(b.id) ?? 0) - (memberCount.get(a.id) ?? 0),
      );
  }, [classes, q, classFilter, memberCount]);

  // The trade name a generic matches, when the search is a brand rather than a generic name:
  // "augmentin" finds "Amoxicillin + clavulanic acid (Augmentin)". Names that start with the
  // search win, then the shortest (the list is shortest first).
  const tradeMatch = useMemo(() => {
    const found = new Map<string, { trade: string; starts: boolean }>();
    if (q.length < 3) return found;
    for (const g of generics) {
      if (g.name.toLowerCase().includes(q)) continue;
      const hits = g.trades.filter((t) => t.toLowerCase().includes(q));
      if (!hits.length) continue;
      const starts = hits.find((t) => t.toLowerCase().startsWith(q) || t.toLowerCase().includes(` ${q}`) || t.toLowerCase().includes(`-${q}`));
      found.set(g.name, { trade: starts ?? hits[0], starts: !!starts });
    }
    return found;
  }, [generics, q]);

  const matches = useMemo(() => {
    let pool = dosedOnly ? generics.filter((g) => g.doses + g.childDoses > 0) : generics;
    if (classFilter !== null) pool = pool.filter((g) => g.classes.includes(classFilter));
    // Most searched (by everyone) first; ties keep their order. Array.sort is stable.
    const popular = (list: GenericSummary[]) => [...list].sort((a, b) => (popularity.get(b.name) ?? 0) - (popularity.get(a.name) ?? 0));
    // While typing, your own last picks that match come first, newest first.
    const recentFirst = (list: GenericSummary[]) => {
      if (!q) return list;
      const mine = recent.map((n) => list.find((g) => g.name === n)).filter((g): g is GenericSummary => !!g);
      return [...mine, ...list.filter((g) => !recent.includes(g.name))];
    };
    if (!q || classFilter !== null)
      return recentFirst(popular(pool.filter((g) => !q || classFilter === null || g.name.toLowerCase().includes(q) || tradeMatch.has(g.name))));
    const byName = (g: GenericSummary) => g.name.toLowerCase();
    const starts = popular(pool.filter((g) => byName(g).startsWith(q)));
    const contains = popular(pool.filter((g) => !byName(g).startsWith(q) && byName(g).includes(q)));
    // Then generics with a matching trade name, brands that start with the search first.
    const viaTrade = pool.filter((g) => tradeMatch.has(g.name)).sort((a, b) => {
        const [ta, tb] = [tradeMatch.get(a.name)!, tradeMatch.get(b.name)!];
        return Number(tb.starts) - Number(ta.starts) || ta.trade.length - tb.trade.length;
      });
    // Then members of the classes that match, so "macrolides" lists azithromycin, clarithromycin...
    const classIdsMatched = new Set(matchingClasses.map((c) => c.id));
    const viaClass = pool.filter((g) => !byName(g).includes(q) && !tradeMatch.has(g.name) && g.classes.some((c) => classIdsMatched.has(c)));
    return recentFirst([...starts, ...contains, ...viaTrade, ...popular(viaClass)]);
  }, [generics, q, dosedOnly, classFilter, matchingClasses, tradeMatch, popularity, recent]);

  const classLabel = (g: GenericSummary) => {
    if (!q || classFilter !== null || g.name.toLowerCase().includes(q) || tradeMatch.has(g.name)) return null;
    // The most specific class that matches: everyday names, then the deepest ATC level.
    const c = g.classes
      .map((id) => classes[id])
      .filter((c) => c.name.toLowerCase().includes(q) || c.code?.toLowerCase() === q)
      .sort((a, b) => (b.code?.length ?? 9) - (a.code?.length ?? 9))[0];
    return c?.name ?? null;
  };

  const showClass = (id: number) => {
    setClassFilter(id);
    setQuery("");
    setSelected(null);
    setSelectedTrade(null);
  };

  return (
    <div className="grid gap-4 md:grid-cols-[18rem_1fr]">
      <div className={`space-y-2 ${selected ? "hidden md:block" : ""}`}>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search: amlodipine, Augmentin, macrolides…"
          aria-label="Search generic names, trade names and drug classes"
          autoFocus
          className="w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        {classFilter !== null && (
          <div className="flex items-center justify-between gap-2 rounded-md bg-teal-50 px-3 py-1.5 text-sm dark:bg-zinc-800">
            <span>
              <span className="font-medium">{classes[classFilter].name}</span>
              {classes[classFilter].code && <span className="ml-1 text-xs text-zinc-500">ATC {classes[classFilter].code}</span>}
            </span>
            <button type="button" onClick={() => setClassFilter(null)} className="text-xs text-teal-700 dark:text-teal-400">
              ✕ All drugs
            </button>
          </div>
        )}
        {matchingClasses.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {matchingClasses.slice(0, 8).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => showClass(c.id)}
                title={c.code ? `WHO ATC ${c.code}` : undefined}
                className="rounded-full border border-teal-600 px-2 py-0.5 text-xs text-teal-800 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-zinc-800"
              >
                {c.name} · {memberCount.get(c.id) ?? 0}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
          <span>
            {matches.length.toLocaleString("en-ZA")} of {generics.length.toLocaleString("en-ZA")} generics
          </span>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={dosedOnly} onChange={(e) => setDosedOnly(e.target.checked)} />
            💊 With doses only
          </label>
        </div>
        <ul className="max-h-[70vh] overflow-y-auto rounded-md border border-zinc-200 dark:border-zinc-800">
          {matches.slice(0, 300).map((g) => (
            <li key={g.name}>
              <button
                type="button"
                onClick={() => {
                  recordMedicinePick(g.name);
                  setSelected(g.name);
                  setSelectedTrade(tradeMatch.get(g.name) ? q : null);
                }}
                className={`flex w-full items-baseline justify-between gap-2 px-3 py-1.5 text-left text-sm hover:bg-teal-50 dark:hover:bg-zinc-800 ${
                  selected === g.name ? "bg-teal-100 font-medium dark:bg-zinc-800" : ""
                }`}
              >
                <span className="min-w-0 break-words">
                  {q && recent.includes(g.name) && (
                    <span className="mr-1 text-zinc-400" title="You looked this up recently">
                      🕘
                    </span>
                  )}
                  {g.name}
                  {tradeMatch.get(g.name) && (
                    <span className="text-zinc-500" title="Trade name">
                      {" "}
                      ({tradeMatch.get(g.name)!.trade})
                    </span>
                  )}
                  {g.doses + g.childDoses > 0 && (
                    <span className="ml-1" title={`${g.doses} adult and ${g.childDoses} children's dose${g.childDoses === 1 ? "" : "s"}`}>
                      💊
                    </span>
                  )}
                  {classLabel(g) && <span className="block text-xs text-zinc-500">{classLabel(g)}</span>}
                </span>
                <span className="shrink-0 text-xs text-zinc-500" title="Registered products">
                  {g.count || "–"}
                </span>
              </button>
            </li>
          ))}
          {matches.length > 300 && (
            <li className="px-3 py-2 text-xs text-zinc-500">Keep typing to narrow the list ({matches.length - 300} more).</li>
          )}
          {matches.length === 0 && <li className="px-3 py-2 text-sm text-zinc-500">No generic matches “{query}”.</li>}
        </ul>
      </div>
      <div className={selected ? "" : "hidden md:block"}>
        {selected ? (
          <Formulations
            name={selected}
            trade={selectedTrade}
            classes={(generics.find((g) => g.name === selected)?.classes ?? []).map((id) => ({ id, ...classes[id] }))}
            onClass={showClass}
            onBack={() => setSelected(null)}
          />
        ) : (
          <p className="rounded-md border border-dashed border-zinc-300 p-6 text-sm text-zinc-500 dark:border-zinc-700">
            Pick a generic name to see its formulations and prices.
          </p>
        )}
      </div>
    </div>
  );
}

const sameAs = (p: MedicineProduct) => `${p.form}|${p.strength.toLowerCase()}`;

function Formulations({
  name,
  trade,
  classes,
  onClass,
  onBack,
}: {
  name: string;
  /** A trade-name search that led here: those products are listed first and highlighted. */
  trade: string | null;
  classes: (DrugClass & { id: number })[];
  onClass: (id: number) => void;
  onBack: () => void;
}) {
  const [state, setState] = useState<{
    name: string;
    products?: MedicineProduct[];
    doses?: MedicineDose[];
    childDoses?: MedicineDose[];
    monographs?: Monographs;
    error?: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    authFetch(`/api/medicines?name=${encodeURIComponent(name)}`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        if (!cancelled) setState({ name, products: body.products, doses: body.doses ?? [], childDoses: body.childDoses ?? [], monographs: body.monographs });
      })
      .catch((e: Error) => !cancelled && setState({ name, error: e.message }));
    return () => {
      cancelled = true;
    };
  }, [name]);

  const current = state?.name === name ? state : null;
  const isTrade = (p: MedicineProduct) => !!trade && p.trade.toLowerCase().includes(trade);
  const products = useMemo(() => {
    const all = current?.products ?? [];
    return trade ? [...all.filter((p) => isTrade(p)), ...all.filter((p) => !isTrade(p))] : all;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, trade]);
  // The cheapest per-unit price for each form and strength, when more than one product has it.
  const cheapest = useMemo(() => {
    const groups = new Map<string, { min: number; n: number }>();
    for (const p of current?.products ?? []) {
      if (p.unitPrice === null) continue;
      const g = groups.get(sameAs(p));
      groups.set(sameAs(p), g ? { min: Math.min(g.min, p.unitPrice), n: g.n + 1 } : { min: p.unitPrice, n: 1 });
    }
    return groups;
  }, [current]);
  const isCheapest = (p: MedicineProduct) => {
    const g = cheapest.get(sameAs(p));
    return !!g && g.n > 1 && p.unitPrice === g.min;
  };

  return (
    <div className="space-y-3">
      <div className="flex items-baseline gap-3">
        <button type="button" onClick={onBack} className="text-sm text-teal-700 md:hidden dark:text-teal-400">
          ← All generics
        </button>
        <h2 className="text-lg font-semibold">{name}</h2>
        {current?.products && (
          <span className="text-sm text-zinc-500">
            {current.products.length} formulation{current.products.length === 1 ? "" : "s"}
          </span>
        )}
      </div>
      {classes.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {[...classes]
            .sort((a, b) => (b.code?.length ?? 9) - (a.code?.length ?? 9))
            .map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onClass(c.id)}
                title={c.code ? `WHO ATC ${c.code}: show every drug in this class` : "Show every drug in this class"}
                className={`rounded-full px-2 py-0.5 text-xs hover:underline ${
                  c.code
                    ? "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                    : "bg-teal-100 text-teal-900 dark:bg-teal-900/40 dark:text-teal-200"
                }`}
              >
                {c.name}
              </button>
            ))}
        </div>
      )}
      <IbccLinks codes={classes.map((c) => c.code)} />
      {current?.monographs && <MonographLinks monographs={current.monographs} />}
      {!current && <p className="text-sm text-zinc-500">Loading…</p>}
      {current?.error && <p className="text-sm text-red-600">Couldn&apos;t load the prices: {current.error}</p>}
      {current?.doses && current.childDoses && current.doses.length + current.childDoses.length > 0 && (
        <Doses key={name} adult={current.doses} child={current.childDoses} />
      )}
      {current?.products && current.products.length === 0 && (
        <p className="text-sm text-zinc-500">No product is registered in the price registry under this name.</p>
      )}
      {current?.products && current.products.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-900">
              <tr>
                <th className="px-3 py-2">Trade name</th>
                <th className="px-3 py-2">Strength</th>
                <th className="px-3 py-2">Form</th>
                <th className="px-3 py-2 text-right">Pack</th>
                <th className="px-3 py-2 text-right">Price (SEP)</th>
                <th className="px-3 py-2 text-right">Per unit</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Sch.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {products.map((p) => (
                <tr key={p.nappi} className={`align-top ${isTrade(p) ? "bg-amber-50 dark:bg-amber-900/20" : ""}`}>
                  <td className="px-3 py-1.5">
                    <div className="font-medium">{p.trade}</div>
                    <div className="text-xs text-zinc-500">
                      {p.company} · NAPPI {p.nappi}
                    </div>
                  </td>
                  <td className="px-3 py-1.5" title={p.ingredients}>
                    {p.strength || "–"}
                  </td>
                  <td className="px-3 py-1.5" title={p.form}>
                    {formLabel(p.form) || "–"}
                  </td>
                  <td className="px-3 py-1.5 text-right">{p.pack || "–"}</td>
                  <td className="px-3 py-1.5 text-right whitespace-nowrap">{rand(p.sep)}</td>
                  <td
                    className={`px-3 py-1.5 text-right whitespace-nowrap ${
                      isCheapest(p)
                        ? "font-semibold text-teal-700 dark:text-teal-400"
                        : ""
                    }`}
                  >
                    {rand(p.unitPrice)}
                  </td>
                  <td className="px-3 py-1.5">{p.type === "O" ? "Originator" : p.type === "G" ? "Generic" : "–"}</td>
                  <td className="px-3 py-1.5">{p.schedule || "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {current?.products && current.products.length > 0 && (
        <p className="text-xs text-zinc-500">
          Per-unit prices compare across pack sizes; the cheapest of each form and strength is in bold. Hover a strength to see the exact
          ingredients and salt.
        </p>
      )}
    </div>
  );
}

const SOURCE_STYLE: Record<string, string> = {
  saasp: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200",
  "eml-hosp": "bg-teal-100 text-teal-900 dark:bg-teal-900/40 dark:text-teal-200",
  "eml-phc": "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200",
  "eml-paed": "bg-violet-100 text-violet-900 dark:bg-violet-900/40 dark:text-violet-200",
  "eml-phc-tables": "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200",
};

/** Adult and children's doses, each given once with every source and page that gives it. */
/** Links to IBCC's drug chapters for this medicine's classes, opened in the in-app reader. */
function IbccLinks({ codes }: { codes: (string | undefined)[] }) {
  const chapters = ibccChaptersForAtc(codes);
  const link = (slug: string, label: string) => (
    <Link
      key={slug}
      href={`/textbooks/ibcc?ch=${encodeURIComponent(slug)}`}
      className="rounded-md border border-teal-600 px-2 py-0.5 text-xs font-medium text-teal-700 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-950"
    >
      {label}
    </Link>
  );
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
      <span className="font-medium">IBCC dosing:</span>
      {chapters.map((c) => link(c.slug, c.title))}
      {link(IBCC_DRUG_HANDBOOK, chapters.length ? "Drug handbook" : "Critical care drug handbook")}
    </p>
  );
}

const EXTERNAL_CHIP =
  "rounded-md border border-zinc-300 px-2 py-0.5 text-xs text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900";

/**
 * Free monographs in place of the SA Medicines Formulary: MSF Essential drugs (dose, contraindications,
 * side effects, pregnancy) and the official SAHPRA package inserts. Both open on their own sites.
 */
function MonographLinks({ monographs }: { monographs: Monographs }) {
  const [allInserts, setAllInserts] = useState(false);
  const inserts = allInserts ? monographs.sahpra : monographs.sahpra.slice(0, 6);
  const routeUnique = (route: string) => monographs.msf.filter((m) => m.route === route).length === 1;
  // "INSULIN, LONG-ACTING injectable" -> "Insulin, long-acting injectable"
  const msfName = (title: string) => title.split(" = ")[0].charAt(0) + title.split(" = ")[0].slice(1).toLowerCase();
  const ext = (href: string, label: string, title?: string) => (
    <a key={href} href={href} target="_blank" rel="noreferrer" title={title} className={EXTERNAL_CHIP}>
      {label} ↗
    </a>
  );
  return (
    <div className="space-y-1 text-xs text-zinc-600 dark:text-zinc-400">
      {monographs.msf.length > 0 && (
        <p className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium" title="Médecins Sans Frontières, Essential drugs: practical guidelines">
            MSF monograph:
          </span>
          {monographs.msf.map((m) => ext(m.url, routeUnique(m.route) ? m.route : msfName(m.title), m.title))}
        </p>
      )}
      <p className="flex flex-wrap items-center gap-1.5">
        <span className="font-medium" title="SAHPRA Medicines Online Directory: the official SA package insert (PI) and patient leaflet (PIL)">
          SAHPRA package inserts:
        </span>
        {inserts.map((m) => ext(m.url, m.title))}
        {monographs.sahpra.length > inserts.length && (
          <button type="button" onClick={() => setAllInserts(true)} className="text-teal-700 hover:underline dark:text-teal-400">
            +{monographs.sahpra.length - inserts.length} more
          </button>
        )}
        {ext(monographs.sahpraSearch, monographs.sahpra.length ? "Search SAHPRA" : "Search SAHPRA for this drug")}
      </p>
    </div>
  );
}

function Doses({ adult, child }: { adult: MedicineDose[]; child: MedicineDose[] }) {
  const [who, setWho] = useState<"adult" | "child">(adult.length ? "adult" : "child");
  const [all, setAll] = useState(false);
  const doses = who === "adult" ? adult : child;
  const shown = all ? doses : doses.slice(0, 8);
  const tab = (value: "adult" | "child", label: string, n: number) => (
    <button
      type="button"
      onClick={() => {
        setWho(value);
        setAll(false);
      }}
      disabled={n === 0}
      aria-pressed={who === value}
      className={`rounded-full px-3 py-0.5 text-sm disabled:opacity-40 ${
        who === value ? "bg-teal-700 text-white dark:bg-teal-600" : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
      }`}
    >
      {label} · {n}
    </button>
  );
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-1 text-sm font-semibold uppercase tracking-wide text-zinc-500">Doses</h3>
        {tab("adult", "Adults", adult.length)}
        {tab("child", "Children", child.length)}
      </div>
      <ul className="divide-y divide-zinc-100 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {shown.map((d, i) => (
          <DoseRow key={`${who}-${i}`} dose={d} />
        ))}
      </ul>
      {doses.length > 8 && (
        <button type="button" onClick={() => setAll(!all)} className="text-sm text-teal-700 dark:text-teal-400">
          {all ? "Show fewer" : `Show all ${doses.length} doses`}
        </button>
      )}
      <p className="text-xs text-zinc-500">
        {who === "child"
          ? "Children's doses are per kg unless stated; never exceed the adult dose. Weight bands come from the PHC standard paediatric dosing tables. Always check the source before prescribing."
          : "Always check the source before prescribing: doses depend on weight, renal function and the indication."}
      </p>
    </section>
  );
}

function DoseRow({ dose }: { dose: MedicineDose }) {
  const [open, setOpen] = useState(false);
  const [bandsOpen, setBandsOpen] = useState(false);
  const conditions = open ? dose.for : dose.for.slice(0, 3);
  // One tag per source, with its pages.
  const bySource = new Map<string, { source: string; pages: number[] }>();
  for (const r of dose.refs) {
    const s = bySource.get(r.key) ?? { source: r.source, pages: [] };
    s.pages.push(r.page);
    bySource.set(r.key, s);
  }
  const more = dose.for.length - 3;
  return (
    <li className="space-y-1 px-3 py-2 text-sm">
      <div>
        <span className="mr-1 rounded bg-zinc-100 px-1.5 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
          {dose.route}
        </span>
        {dose.dose}
      </div>
      {dose.for.length > 0 && (
        <div className="text-xs text-zinc-500">
          {conditions.join(" · ")}
          {more > 0 && (
            <button type="button" onClick={() => setOpen(!open)} className="ml-1 text-teal-700 dark:text-teal-400">
              {open ? "less" : `+${more} more`}
            </button>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1">
        {[...bySource.entries()].map(([key, s]) => (
          <SourceTag key={key} sourceKey={key} source={s.source} pages={s.pages} showAll={open} />
        ))}
        {dose.bands && (
          <button type="button" onClick={() => setBandsOpen(!bandsOpen)} className="text-xs text-teal-700 dark:text-teal-400">
            {bandsOpen ? "Hide weight bands" : "⚖️ Weight bands"}
          </button>
        )}
      </div>
      {dose.bands && bandsOpen && (
        <table className="mt-1 text-xs">
          <thead className="text-zinc-500">
            <tr>
              <th className="pr-4 text-left font-normal">{dose.bands.some((b) => b[0]) ? "Weight" : ""}</th>
              <th className="pr-4 text-left font-normal">Dose</th>
              <th className="text-left font-normal">Usual age</th>
            </tr>
          </thead>
          <tbody>
            {dose.bands.map(([weight, amount, age], i) => (
              <tr key={i}>
                <td className="pr-4 whitespace-nowrap">{weight}</td>
                <td className="pr-4 whitespace-nowrap font-medium">{amount}</td>
                <td className="text-zinc-500">{age}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </li>
  );
}

function SourceTag({ sourceKey, source, pages, showAll }: { sourceKey: string; source: string; pages: number[]; showAll: boolean }) {
  const className = `whitespace-nowrap rounded px-2 py-0.5 text-xs ${
    SOURCE_STYLE[sourceKey] ?? "bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-200"
  }`;
  const listed = showAll ? pages : pages.slice(0, 3);
  const extra = pages.length - listed.length;
  const pageText = `${pages.length > 1 ? "pp." : "p."} ${listed.join(", ")}${extra > 0 ? ` +${extra}` : ""}`;
  if (sourceKey === "saasp") {
    return (
      <a href={`/textbooks?book=saasp-2026&page=${pages[0]}&from=medicine%20prices`} className={`${className} hover:underline`}>
        {source}, {pageText}
      </a>
    );
  }
  return (
    <span className={className} title={`${source}, ${pages.length > 1 ? "pages" : "page"} ${pages.join(", ")}`}>
      {source}, {pageText}
    </span>
  );
}
