import type { Metadata } from "next";
import { Suspense } from "react";
import { AhaAlgorithms } from "@/components/aha/AhaAlgorithms";

export const metadata: Metadata = {
  title: "AHA resuscitation algorithms",
};

export default function AlgorithmsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">AHA resuscitation algorithms</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Every algorithm from the 2025 American Heart Association Guidelines for CPR and Emergency Cardiovascular Care:
          adult BLS and ACLS, special circumstances, pediatric and neonatal. Each chart opens here from cpr.heart.org (online
          only), with AHA&apos;s PDF and text version a tap away.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <AhaAlgorithms />
      </Suspense>
    </div>
  );
}
