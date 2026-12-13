import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { AddResource } from "@/components/uploads/AddResource";
import { listAllTopics, listUploads } from "@/lib/uploads/store";

export const metadata: Metadata = {
  title: "Add resource",
};

async function AddResourceData() {
  await connection(); // your uploads change as you add them
  return <AddResource topics={listAllTopics()} uploads={listUploads()} />;
}

export default function AddResourcePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Add a resource</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Upload a file or take a photo (notes, an ECG, an X-ray, a guideline page) and say which topics it&apos;s about.
        </p>
      </div>
      <div className="max-w-3xl rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
        <strong className="font-medium">To do: decide where uploads are stored.</strong> For now they&apos;re only on this
        computer (<code className="text-xs">data/uploads/</code>, with details in{" "}
        <code className="text-xs">data/uploads.sqlite</code>): not in git and not backed up.
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <AddResourceData />
      </Suspense>
    </div>
  );
}
