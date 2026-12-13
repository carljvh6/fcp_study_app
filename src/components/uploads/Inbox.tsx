"use client";

import Link from "next/link";
import { useState } from "react";
import { updateResource, useUploads } from "@/lib/uploads/client";
import { cleanUrl, type UploadedResource, type UploadTopic } from "@/lib/uploads/types";
import { confirmDelete, inputClass, PiiBadge, PiiCheckbox, ResourcePreview, resourceMeta, TopicPicker, useOpenResource } from "./shared";

/** The resources you've added but not filed yet: review each, add topics, then mark it sorted. */
export function Inbox({ topics }: { topics: UploadTopic[] }) {
  const { data, error } = useUploads();
  const { open, problem, setProblem } = useOpenResource();
  // Oldest first: work through them in the order you added them.
  const inbox = (data ?? []).filter((u) => u.status === "inbox").reverse();

  if (error) return <p className="text-sm text-rose-600">Couldn&apos;t load your Inbox: {error}</p>;
  if (!data) return <p className="text-sm text-zinc-500">Loading…</p>;
  if (inbox.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
        Nothing to sort. Things you <Link href="/add-resource" className="text-teal-700 hover:underline dark:text-teal-300">add</Link> without topics land here.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      {problem && <p className="text-sm text-rose-600">{problem}</p>}
      <ul className="space-y-4">
        {inbox.map((u) => (
          <InboxItem key={u.id} resource={u} topics={topics} onOpen={() => open(u)} onError={setProblem} />
        ))}
      </ul>
    </div>
  );
}

function InboxItem({
  resource: r,
  topics,
  onOpen,
  onError,
}: {
  resource: UploadedResource;
  topics: UploadTopic[];
  onOpen: () => void;
  onError: (message: string) => void;
}) {
  // Edits are kept here until you save or mark it sorted, so typing doesn't write on every key.
  const [title, setTitle] = useState(r.title);
  const [notes, setNotes] = useState(r.notes ?? "");
  const [url, setUrl] = useState(r.url ?? "");
  const [chosen, setChosen] = useState<UploadTopic[]>(r.topics);
  const [pii, setPii] = useState(r.containsPii);
  const [warning, setWarning] = useState<string | null>(null);

  const changed =
    title !== r.title || notes !== (r.notes ?? "") || url !== (r.url ?? "") || pii !== r.containsPii || JSON.stringify(chosen.map((t) => t.id)) !== JSON.stringify(r.topics.map((t) => t.id));

  const save = (sorted: boolean) => {
    let cleanedUrl: string | null | undefined;
    if (r.kind !== "file") {
      cleanedUrl = url.trim() ? cleanUrl(url) : null;
      if (url.trim() && !cleanedUrl) return setWarning("That link should be a web link (http or https).");
      if (r.kind === "link" && !cleanedUrl) return setWarning("A link needs its URL.");
    }
    if (sorted && chosen.length === 0 && !confirm("Mark it sorted without any topics?")) return;
    setWarning(null);
    updateResource(r.id, {
      title,
      notes,
      containsPii: pii,
      topics: chosen,
      ...(cleanedUrl !== undefined ? { url: cleanedUrl } : {}),
      ...(sorted ? { status: "sorted" as const } : {}),
    });
  };

  const label = "mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400";
  return (
    <li className="flex flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white sm:flex-row dark:border-zinc-800 dark:bg-zinc-900">
      <div className="sm:w-56 sm:shrink-0">
        <ResourcePreview resource={r} onOpen={onOpen} />
        <p className="flex items-center gap-2 px-3 py-2 text-xs text-zinc-500">
          <span className="flex-1">{resourceMeta(r)}</span>
          {r.containsPii && <PiiBadge />}
        </p>
      </div>
      <div className="flex-1 space-y-3 p-4">
        <div>
          <label className={label} htmlFor={`title-${r.id}`}>
            Title
          </label>
          <input id={`title-${r.id}`} value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
        </div>
        {r.kind !== "file" && (
          <div>
            <label className={label} htmlFor={`url-${r.id}`}>
              Link {r.kind === "podcast" && "(optional)"}
            </label>
            <input id={`url-${r.id}`} type="text" inputMode="url" autoCapitalize="off" spellCheck={false} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className={inputClass} />
          </div>
        )}
        <div>
          <label className={label} htmlFor={`notes-${r.id}`}>
            Notes
          </label>
          <textarea id={`notes-${r.id}`} value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={inputClass} />
        </div>
        <div>
          <span className={label}>Topics</span>
          <TopicPicker topics={topics} chosen={chosen} onChange={setChosen} inputClass={inputClass} />
        </div>
        <PiiCheckbox checked={pii} onChange={setPii} />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => save(true)}
            className="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
            title="File it under its topics and take it out of the Inbox"
          >
            ✓ Mark sorted
          </button>
          <button
            type="button"
            onClick={() => save(false)}
            disabled={!changed}
            className="rounded-md border border-zinc-300 px-3 py-2 text-sm hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            Save changes
          </button>
          <button type="button" onClick={() => void confirmDelete(r, onError)} className="ml-auto text-sm text-zinc-500 hover:text-rose-600 hover:underline">
            Delete
          </button>
          {warning && <p className="w-full text-sm text-rose-600">{warning}</p>}
        </div>
      </div>
    </li>
  );
}
