"use client";

import Link from "next/link";
import { useState } from "react";
import {
  deleteFeatureRequest,
  updateFeatureRequest,
  useFeatureRequests,
  type FeatureRequest,
} from "@/lib/feature-requests/client";
import { updateResource, useUploads } from "@/lib/uploads/client";
import { cleanUrl, hasStoredFile, hasUrl, type LibraryKind, type LinkCategory, type UploadedResource, type UploadTopic } from "@/lib/uploads/types";
import { confirmDelete, inputClass, LibraryPicker, LinkCategoryPicker, LinkPdfControl, PiiBadge, PiiCheckbox, ResourcePreview, ResourceShareButton, resourceMeta, ShareCheckbox, TopicPicker, useOpenResource } from "./shared";

/** The Inbox: resources to sort, then your feature requests for the app. */
export function Inbox({ topics }: { topics: UploadTopic[] }) {
  return (
    <div className="space-y-10">
      <section>
        <h2 className="mb-3 text-lg font-semibold">To sort</h2>
        <ResourcesToSort topics={topics} />
      </section>
      <FeatureRequests />
    </div>
  );
}

/** The resources you've added but not filed yet: review each, add topics, then mark it sorted. */
function ResourcesToSort({ topics }: { topics: UploadTopic[] }) {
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
  const [library, setLibrary] = useState<LibraryKind | null>(r.library ?? null);
  const [shared, setShared] = useState(!!r.shared);
  const [linkCategory, setLinkCategory] = useState<LinkCategory | null>(r.linkCategory ?? null);
  const [warning, setWarning] = useState<string | null>(null);

  // Files and links can go in the ECG or Imaging library; library files can keep their source link.
  const canLibrary = r.kind === "file" || r.kind === "link";
  const showUrl = hasUrl(r) || (r.kind === "file" && (!!library || !!r.url));
  const changed =
    title !== r.title || notes !== (r.notes ?? "") || url !== (r.url ?? "") || pii !== r.containsPii || library !== (r.library ?? null) || shared !== !!r.shared || linkCategory !== (r.linkCategory ?? null) || JSON.stringify(chosen.map((t) => t.id)) !== JSON.stringify(r.topics.map((t) => t.id));

  const save = (sorted: boolean) => {
    let cleanedUrl: string | null | undefined;
    if (showUrl) {
      cleanedUrl = url.trim() ? cleanUrl(url) : null;
      if (url.trim() && !cleanedUrl) return setWarning("That link should be a web link (http or https).");
      if (r.kind === "link" && !cleanedUrl && !hasStoredFile(r)) return setWarning("A link needs its URL (or a PDF).");
    }
    if (sorted && chosen.length === 0 && !confirm("Mark it sorted without any topics?")) return;
    setWarning(null);
    updateResource(r.id, {
      title,
      notes,
      containsPii: pii,
      topics: chosen,
      ...(canLibrary ? { library, shared: shared && !pii } : {}),
      ...(r.kind === "link" ? { linkCategory } : {}),
      ...(cleanedUrl !== undefined ? { url: cleanedUrl } : {}),
      ...(sorted ? { status: "sorted" as const } : {}),
    }, r);
  };

  const label = "mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400";
  return (
    <li className="flex flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white sm:flex-row dark:border-zinc-800 dark:bg-zinc-900">
      <div className="sm:w-56 sm:shrink-0">
        <ResourcePreview resource={r} onOpen={onOpen} />
        <p className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs text-zinc-500">
          <span className="flex-1">{resourceMeta(r)}</span>
          {r.containsPii && <PiiBadge />}
          <ResourceShareButton resource={r} />
        </p>
      </div>
      <div className="flex-1 space-y-3 p-4">
        <div>
          <label className={label} htmlFor={`title-${r.id}`}>
            Title
          </label>
          <input id={`title-${r.id}`} value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
        </div>
        {r.kind === "link" && (
          <div>
            <span className={label}>Type of link</span>
            <LinkCategoryPicker value={linkCategory} onChange={setLinkCategory} />
          </div>
        )}
        {r.kind === "link" && <LinkPdfControl resource={r} />}
        {canLibrary && (
          <div>
            <span className={label}>Image library</span>
            <LibraryPicker value={library} onChange={setLibrary} />
          </div>
        )}
        {showUrl && (
          <div>
            <label className={label} htmlFor={`url-${r.id}`}>
              Link {r.kind !== "link" && "(optional)"}
            </label>
            <input id={`url-${r.id}`} type="text" inputMode="url" autoCapitalize="off" spellCheck={false} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className={inputClass} />
          </div>
        )}
        <div>
          <label className={label} htmlFor={`notes-${r.id}`}>
            {library ? "Description" : "Notes"}
          </label>
          <textarea id={`notes-${r.id}`} value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={inputClass} />
        </div>
        <div>
          <span className={label}>Topics</span>
          <TopicPicker topics={topics} chosen={chosen} onChange={setChosen} inputClass={inputClass} />
        </div>
        <PiiCheckbox checked={pii} onChange={setPii} />
        {canLibrary && <ShareCheckbox checked={shared} onChange={setShared} pii={pii} />}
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

/** Ideas for the app: open ones newest first, then the done ones folded away. */
function FeatureRequests() {
  const { data, error } = useFeatureRequests();
  const open = (data ?? []).filter((f) => f.status !== "done");
  const done = (data ?? []).filter((f) => f.status === "done");
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">
        💡 Feature requests {data && <span className="text-sm font-normal text-zinc-500">({open.length} open)</span>}
      </h2>
      {error ? (
        <p className="text-sm text-rose-600">Couldn&apos;t load your feature requests: {error}</p>
      ) : !data ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : (
        <>
          {open.length === 0 ? (
            <p className="text-sm text-zinc-500">
              No open requests. Add one on <Link href="/add-resource" className="text-teal-700 hover:underline dark:text-teal-300">Add resource</Link> (💡 Feature request).
            </p>
          ) : (
            <ul className="space-y-2">
              {open.map((f) => (
                <FeatureItem key={f.id} request={f} />
              ))}
            </ul>
          )}
          {done.length > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm text-zinc-600 dark:text-zinc-400">Done ({done.length})</summary>
              <ul className="mt-2 space-y-2">
                {done.map((f) => (
                  <FeatureItem key={f.id} request={f} />
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}

function FeatureItem({ request: f }: { request: FeatureRequest }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(f.title);
  const [details, setDetails] = useState(f.details ?? "");
  const isDone = f.status === "done";
  const date = new Date(f.createdAt).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" });
  const button = "text-sm text-zinc-500 hover:underline";

  if (editing) {
    return (
      <li className="space-y-2 rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
        <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Feature request" className={inputClass} />
        <textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={3} aria-label="Details" placeholder="Details" className={inputClass} />
        <div className="flex gap-3">
          <button
            type="button"
            disabled={!title.trim()}
            onClick={() => {
              updateFeatureRequest(f.id, { title, details });
              setEditing(false);
            }}
            className="rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => {
              setTitle(f.title);
              setDetails(f.details ?? "");
              setEditing(false);
            }}
            className={button}
          >
            Cancel
          </button>
        </div>
      </li>
    );
  }
  return (
    <li className="flex items-start gap-3 rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="min-w-0 flex-1">
        <p className={`font-medium ${isDone ? "text-zinc-500 line-through" : ""}`}>{f.title}</p>
        {f.details && <p className="mt-1 whitespace-pre-wrap text-sm text-zinc-600 dark:text-zinc-400">{f.details}</p>}
        <p className="mt-1 text-xs text-zinc-500">{date}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          onClick={() => updateFeatureRequest(f.id, { status: isDone ? "open" : "done" })}
          className={isDone ? button : "rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700"}
        >
          {isDone ? "Reopen" : "✓ Mark done"}
        </button>
        <button type="button" onClick={() => setEditing(true)} className={button}>
          Edit
        </button>
        <button
          type="button"
          onClick={() => confirm(`Delete “${f.title}”?`) && deleteFeatureRequest(f.id)}
          className="text-sm text-zinc-500 hover:text-rose-600 hover:underline"
        >
          Delete
        </button>
      </div>
    </li>
  );
}
