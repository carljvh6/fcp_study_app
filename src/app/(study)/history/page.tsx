import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { HistoryList } from "@/components/history/HistoryList";
import { listHistory } from "@/lib/history/store";
import { part2Topics } from "@/lib/syllabus/part2";

export const metadata: Metadata = {
  title: "History",
};

// Syllabus section heading → topic slug, to open a topic's box from the history.
const slugForSection = Object.fromEntries(part2Topics.map((t) => [t.sourceTitle, t.slug]));

async function HistoryData() {
  await connection(); // the history grows as you use the app, so read it on every request
  return <HistoryList events={listHistory()} slugForSection={slugForSection} />;
}

export default function HistoryPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">History</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Every topic you opened, textbook page you went to and podcast you listened to, newest first. Click
          one to go back to it. Saved on this computer in <code className="text-xs">data/history.sqlite</code>.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <HistoryData />
      </Suspense>
    </div>
  );
}
