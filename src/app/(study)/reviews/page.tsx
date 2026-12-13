import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { ReviewsDashboard } from "@/components/reviews/ReviewsDashboard";
import { getReviewOverview } from "@/lib/reviews/store";

export const metadata: Metadata = {
  title: "Reviews",
};

async function ReviewsData() {
  await connection(); // reviews change as you log them, so read them on every request
  return <ReviewsDashboard overview={getReviewOverview()} />;
}

export default function ReviewsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reviews</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Everything you&apos;ve logged: what&apos;s due, how much of each chapter you&apos;ve covered, every reviewed
          topic and the full review log. Click a topic to open its resources and log another review. Stored in the{" "}
          <code className="text-xs">review_events</code> and <code className="text-xs">review_schedule</code> tables of{" "}
          <code className="text-xs">db/fcp_resources.sqlite</code>.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <ReviewsData />
      </Suspense>
    </div>
  );
}
