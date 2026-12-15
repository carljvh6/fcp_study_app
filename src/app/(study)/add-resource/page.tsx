import type { Metadata } from "next";
import { AddResource } from "@/components/uploads/AddResource";
import { topics } from "@/lib/resources/reference";

export const metadata: Metadata = {
  title: "Add resource",
};

export default function AddResourcePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Add a resource</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Add a file or photo (notes, an ECG, an X-ray, a guideline page), a link, or a podcast. Topics are optional:
          without them it waits in your Inbox to sort later. Put ECGs and X-rays in the Image library by choosing ECG or Imaging, and flowcharts by choosing Algorithm. Files go straight from this browser to your private Firebase
          Storage, up to 25 MB each.
        </p>
      </div>
      <AddResource topics={topics.map(({ id, name, chapter, category }) => ({ id, name, chapter, category }))} />
    </div>
  );
}
