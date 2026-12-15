import type { Metadata } from "next";
import { GuidelineBrowser } from "@/components/guidelines/GuidelineBrowser";
import { guidelines } from "@/lib/guidelines/data";
import { topics } from "@/lib/resources/reference";

export const metadata: Metadata = {
  title: "Treatment guidelines",
};

// Systems in syllabus order, with "General" (cross-cutting guidelines such as the SA STGs) first.
const systems = ["General", ...new Set(topics.map((t) => t.chapter))].filter((s) => guidelines.some((g) => g.systems.includes(s)));

export default function GuidelinesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Treatment guidelines</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          The most-cited guideline for each high-yield Part II topic, by system, with the South African ones marked 🇿🇦.
          Each link goes to the publisher&apos;s page, or to a PubMed search that finds the paper first. Guidelines you
          save yourself (links of type “Treatment guidelines”) are listed at the top.
        </p>
      </div>
      <GuidelineBrowser guidelines={guidelines} systems={systems} />
    </div>
  );
}
