import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ImportToFirestore } from "@/components/dev/ImportToFirestore";
import { readLocalData } from "@/lib/dev-import/read-local";

export const metadata: Metadata = {
  title: "Import local data",
};

// Reads local files: there's nothing to validate for instant navigation.
export const instant = false;

async function LocalData() {
  await connection(); // read the files on every visit
  return <ImportToFirestore local={await readLocalData()} />;
}

/**
 * One-time import of the old local data (SQLite and JSON) into your Firestore account. Only in
 * `npm run dev`: the server reads the files on this computer, and the signed-in browser writes
 * them to Firestore, so no service-account credentials are needed. Everywhere else it's a 404.
 */
export default function ImportPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Import local data into Firestore</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Copies your reviews, review list, history, playlist, podcast positions from the files on this computer
          (<code className="text-xs">db/fcp_resources.sqlite</code>, <code className="text-xs">data/priority-topics.json</code>,{" "}
          <code className="text-xs">data/history.sqlite</code>, <code className="text-xs">data/playlist.sqlite</code>), and your
          uploads (<code className="text-xs">data/uploads.sqlite</code> and the files in <code className="text-xs">data/uploads/</code>, to
          Firebase Storage) to your
          account. Safe to run again: imported rows keep fixed ids, so a second run overwrites them rather than adding
          copies. The local files aren&apos;t changed.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Reading local files…</p>}>
        <LocalData />
      </Suspense>
    </main>
  );
}
