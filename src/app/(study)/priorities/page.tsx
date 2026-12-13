import type { Metadata } from "next";
import { PrioritiesLive } from "@/components/priorities/PrioritiesBoard";
import { part2Topics } from "@/lib/syllabus/part2";

export const metadata: Metadata = {
  title: "Priority topics",
};

const syllabusOptions = part2Topics.map((t) => ({ slug: t.slug, title: t.title }));

export default function PrioritiesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Priority topics</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Your review list, in the order you want to review. Add topics here or from the Part II
          topics tab. The list is saved to your account in Firestore.
        </p>
      </div>
      <PrioritiesLive syllabusTopics={syllabusOptions} />
    </div>
  );
}
