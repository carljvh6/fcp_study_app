import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { TopicsBrowser } from "@/components/topics/TopicsBrowser";
import { listPriorityTopics } from "@/lib/priorities/store";
import { reviewKey } from "@/lib/priorities/types";
import { part2Topics } from "@/lib/syllabus/part2";

export const metadata: Metadata = {
  title: "Part II topics",
};

/** Marks the entries already on the review list. Read per request, since the list changes. */
async function TopicsWithReviewList() {
  await connection();
  const inList = (await listPriorityTopics()).map((i) => reviewKey(i.title, i.syllabusTopic));
  return <TopicsBrowser topics={part2Topics} inList={inList} />;
}

export default function TopicsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">FCP(SA) Part II topics</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          The core syllabus for Part II, grouped by system as in Appendix B of the CMSA FCP(SA)
          regulations (July 2025). <strong className="font-medium">Must know</strong> conditions
          need full diagnosis and comprehensive care; <strong className="font-medium">must
          recognise</strong> conditions need recognition, initial care and referral.
        </p>
      </div>
      <Suspense fallback={<TopicsBrowser topics={part2Topics} />}>
        <TopicsWithReviewList />
      </Suspense>
    </div>
  );
}
