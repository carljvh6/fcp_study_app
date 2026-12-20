import type { Metadata } from "next";
import { Suspense } from "react";
import { IbccReader } from "@/components/ibcc/IbccReader";
import { BookPicker, IBCC_VALUE } from "@/components/textbooks/BookPicker";
import { TEXTBOOKS } from "@/lib/textbooks";

export const metadata: Metadata = {
  title: "IBCC",
};

export default function IbccPage() {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Internet Book of Critical Care</h1>
        <BookPicker books={TEXTBOOKS.map((b) => ({ slug: b.slug, title: b.title, openToVisitors: !!b.openToVisitors }))} current={IBCC_VALUE} />
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <IbccReader />
      </Suspense>
    </div>
  );
}
