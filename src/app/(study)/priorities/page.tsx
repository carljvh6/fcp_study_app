import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PrioritiesBoard } from "@/components/priorities/PrioritiesBoard";
import { listPriorityTopics } from "@/lib/priorities/store";
import { part2Topics } from "@/lib/syllabus/part2";

export const metadata: Metadata = {
  title: "Priority topics",
};

const syllabusOptions = part2Topics.map((t) => ({ slug: t.slug, title: t.title }));

async function PrioritiesData() {
  await connection(); // the list changes as you edit it, so read it on every request
  const items = await listPriorityTopics();
  return <PrioritiesBoard items={items} syllabusTopics={syllabusOptions} />;
}

export default function PrioritiesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Priority topics</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Your review list, in the order you want to review. Add topics here or from the Part II
          topics tab. The list is saved on this computer in <code className="text-xs">data/priority-topics.json</code>.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <PrioritiesData />
      </Suspense>
    </div>
  );
}
