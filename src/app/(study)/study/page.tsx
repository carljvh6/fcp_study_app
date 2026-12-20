import type { Metadata } from "next";
import { HistoryLive } from "@/components/history/HistoryList";
import { PrioritiesLive } from "@/components/priorities/PrioritiesBoard";
import { ReviewsLive } from "@/components/reviews/ReviewsDashboard";
import { topics } from "@/lib/resources/reference";
import type { ReviewTopic } from "@/lib/reviews/types";
import { part2Topics } from "@/lib/syllabus/part2";

export const metadata: Metadata = {
  title: "FCP Part II",
};

const syllabusOptions = part2Topics.map((t) => ({ slug: t.slug, title: t.title }));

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

// Syllabus section heading → topic slug, to open a topic's box from the history.
const slugForSection = Object.fromEntries(part2Topics.map((t) => [t.sourceTitle, t.slug]));

function Section({ id, title, intro, children }: { id: string; title: string; intro: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-32 space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">{intro}</p>
      </div>
      {children}
    </section>
  );
}

/** FCP Part II: your priority topics in a box at the top, then your reviews, then your history. */
export default function StudyPage() {
  return (
    <div className="space-y-12">
      <div id="priorities" className="scroll-mt-32 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mb-4">
          <h1 className="text-2xl font-semibold tracking-tight">Priority topics</h1>
          <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
            Your review list, in the order you want to review. Add topics here or from the Part II topics tab.
          </p>
        </div>
        <PrioritiesLive syllabusTopics={syllabusOptions} />
      </div>
      <Section
        id="reviews"
        title="Reviews"
        intro={
          <>
            What&apos;s due, how much of each chapter you&apos;ve covered, every reviewed topic and the full review log.
            Click a topic to open its resources and log another review.
          </>
        }
      >
        <ReviewsLive topics={reviewTopics} />
      </Section>
      <Section
        id="history"
        title="History"
        intro="Every topic you opened, textbook page you went to and podcast you listened to, newest first. Click one to go back to it."
      >
        <HistoryLive slugForSection={slugForSection} />
      </Section>
    </div>
  );
}
