import type { Metadata } from "next";
import { MedicineBrowser } from "@/components/medicines/MedicineBrowser";
import { drugClasses, genericList, medicineSource } from "@/lib/medicines/data";

export const metadata: Metadata = {
  title: "Medicines",
};

export default function MedicinesPage() {
  const published = medicineSource.published
    ? new Date(medicineSource.published).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric" })
    : null;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Medicines</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Every medicine registered in South Africa, by generic name (search a trade name such as Augmentin to find its generic). Pick one to see its trade names, forms, pack sizes
          and Single Exit Prices (private-sector price incl. VAT, before the dispensing fee). From the Health
          department&apos;s{" "}
          <a href={medicineSource.url} target="_blank" rel="noreferrer" className="text-teal-700 underline dark:text-teal-400">
            Database of Medicine Prices
          </a>
          {published && <>, {published}</>}. Discontinued products are left out. 💊 marks generics with adult or
          children&apos;s doses, each labelled with its source: the SAASP antibiotic guide, the national Essential
          Medicines List (adult hospital, paediatric hospital and primary care STGs, with the paediatric weight-band
          tables) and the main ESC, SA HIV/TB, GINA and other guidelines. Search a drug class
          (macrolides, bisphosphonates, beta-lactams, statins…) to see the drugs in it; classes follow the WHO ATC
          classification. Each generic links to its free MSF Essential drugs monograph and to the official SAHPRA
          package inserts (PI and patient leaflet), which open on their own sites.
        </p>
      </div>
      <MedicineBrowser generics={genericList} classes={drugClasses} />
    </div>
  );
}
