import type { Metadata } from "next";
import { NoVisitors } from "@/components/auth/NoVisitors";
import { ImageLibrary } from "@/components/library/ImageLibrary";
import { topics } from "@/lib/resources/reference";

export const metadata: Metadata = {
  title: "Image library",
};

export default function LibraryPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Image library</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Every picture you&apos;ve uploaded, and your ECGs, imaging (X-rays, CTs, MRIs, ultrasound) and graphic algorithms, each with its
          topics, a description and where it came from. Community shows what everyone has chosen to share. Filter by
          library or topic, or search the descriptions.
        </p>
      </div>
      <NoVisitors what="The image library">
        <ImageLibrary topics={topics.map(({ id, name, chapter, category }) => ({ id, name, chapter, category }))} />
      </NoVisitors>
    </div>
  );
}
