import type { Metadata } from "next";
import { HistoryLive } from "@/components/history/HistoryList";
import { part2Topics } from "@/lib/syllabus/part2";

export const metadata: Metadata = {
  title: "History",
};

// Syllabus section heading → topic slug, to open a topic's box from the history.
const slugForSection = Object.fromEntries(part2Topics.map((t) => [t.sourceTitle, t.slug]));

export default function HistoryPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">History</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Every topic you opened, textbook page you went to and podcast you listened to, newest first. Click
          one to go back to it. Saved to your account in Firestore.
        </p>
      </div>
      <HistoryLive slugForSection={slugForSection} />
    </div>
  );
}
