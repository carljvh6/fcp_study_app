import type { Metadata } from "next";
import { ReviewsLive } from "@/components/reviews/ReviewsDashboard";
import { topics } from "@/lib/resources/reference";
import type { ReviewTopic } from "@/lib/reviews/types";
import { part2Topics } from "@/lib/syllabus/part2";

export const metadata: Metadata = {
  title: "Reviews",
};

const KIND_FOR_CATEGORY: Record<string, string> = {
  presentation: "presentations",
  must_know: "must-know",
  must_recognise: "must-recognise",
  procedure: "procedures",
  interpretation: "interpretation",
  topic: "other",
};

// Every syllabus topic, in syllabus order, with what's needed to open its resources box. Your reviews
// are joined to these in the browser.
const slugFor = new Map(part2Topics.map((t) => [t.sourceTitle, t.slug]));
const reviewTopics: ReviewTopic[] = topics.map((t) => ({
  id: t.id,
  name: t.name,
  chapter: t.chapter,
  category: t.category,
  section: t.syllabusSection,
  kind: KIND_FOR_CATEGORY[t.category] ?? "other",
  syllabusTopic: slugFor.get(t.syllabusSection) ?? "",
}));

export default function ReviewsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reviews</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Everything you&apos;ve logged: what&apos;s due, how much of each chapter you&apos;ve covered, every reviewed
          topic and the full review log. Click a topic to open its resources and log another review. Saved to your
          account in Firestore.
        </p>
      </div>
      <ReviewsLive topics={reviewTopics} />
    </div>
  );
}
