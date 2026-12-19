"use client";

import { useEffect, useMemo, useState } from "react";
import { authFetch } from "@/lib/firebase/auth-fetch";
import { formLabel, type GenericSummary, type MedicineProduct } from "@/lib/medicines/types";

const rand = (n: number | null) =>
  n === null ? "–" : `R${n.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * The Medicine prices tab: a searchable list of generic names on the left, and every
 * formulation of the chosen generic (trade name, strength, form, pack, prices) on the right.
 */
export function MedicineBrowser({ generics }: { generics: GenericSummary[] }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!q) return generics;
    const starts = generics.filter((g) => g.name.toLowerCase().startsWith(q));
    const contains = generics.filter((g) => !g.name.toLowerCase().startsWith(q) && g.name.toLowerCase().includes(q));
    return [...starts, ...contains];
  }, [generics, q]);

  return (
    <div className="grid gap-4 md:grid-cols-[18rem_1fr]">
      <div className={`space-y-2 ${selected ? "hidden md:block" : ""}`}>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search: amlodipine, insulin…"
          aria-label="Search generic names"
          autoFocus
          className="w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        <p className="text-xs text-zinc-500">
          {matches.length.toLocaleString("en-ZA")} of {generics.length.toLocaleString("en-ZA")} generics
        </p>
        <ul className="max-h-[70vh] overflow-y-auto rounded-md border border-zinc-200 dark:border-zinc-800">
          {matches.slice(0, 300).map((g) => (
            <li key={g.name}>
              <button
                type="button"
                onClick={() => setSelected(g.name)}
                className={`flex w-full items-baseline justify-between gap-2 px-3 py-1.5 text-left text-sm hover:bg-teal-50 dark:hover:bg-zinc-800 ${
                  selected === g.name ? "bg-teal-100 font-medium dark:bg-zinc-800" : ""
                }`}
              >
                <span className="min-w-0 break-words">{g.name}</span>
                <span className="shrink-0 text-xs text-zinc-500">{g.count}</span>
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
          <Formulations name={selected} onBack={() => setSelected(null)} />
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

function Formulations({ name, onBack }: { name: string; onBack: () => void }) {
  const [state, setState] = useState<{ name: string; products?: MedicineProduct[]; error?: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    authFetch(`/api/medicines?name=${encodeURIComponent(name)}`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        if (!cancelled) setState({ name, products: body.products });
      })
      .catch((e: Error) => !cancelled && setState({ name, error: e.message }));
    return () => {
      cancelled = true;
    };
  }, [name]);

  const current = state?.name === name ? state : null;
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
      {!current && <p className="text-sm text-zinc-500">Loading…</p>}
      {current?.error && <p className="text-sm text-red-600">Couldn&apos;t load the prices: {current.error}</p>}
      {current?.products && (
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
              {current.products.map((p) => (
                <tr key={p.nappi} className="align-top">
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
      {current?.products && (
        <p className="text-xs text-zinc-500">
          Per-unit prices compare across pack sizes; the cheapest of each form and strength is in bold. Hover a strength to see the exact
          ingredients and salt.
        </p>
      )}
    </div>
  );
}
