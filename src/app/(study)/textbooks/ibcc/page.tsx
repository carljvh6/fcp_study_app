import type { Metadata } from "next";
import { Suspense } from "react";
import { IbccReader } from "@/components/ibcc/IbccReader";

export const metadata: Metadata = {
  title: "IBCC",
};

export default function IbccPage() {
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-semibold tracking-tight">Internet Book of Critical Care</h1>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <IbccReader />
      </Suspense>
    </div>
  );
}
