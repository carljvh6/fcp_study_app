import type { Metadata } from "next";
import { Inbox } from "@/components/uploads/Inbox";
import { topics } from "@/lib/resources/reference";

export const metadata: Metadata = {
  title: "Inbox",
};

export default function InboxPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Inbox</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Resources you&apos;ve added but not filed yet, oldest first. Open each one, add the topics it falls under, tidy
          the title and notes, and mark it sorted: it then shows with your other resources on Add resource. Your feature
          requests for the app are below.
        </p>
      </div>
      <Inbox topics={topics.map(({ id, name, chapter, category }) => ({ id, name, chapter, category }))} />
    </div>
  );
}
