"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { updateResource, useUploads } from "@/lib/uploads/client";
import { cleanUrl, LIBRARIES, type LibraryKind, type UploadedResource, type UploadTopic } from "@/lib/uploads/types";
import {
  confirmDelete,
  hostOf,
  inputClass,
  LibraryPicker,
  PiiBadge,
  PiiCheckbox,
  ResourcePreview,
  resourceMeta,
  TopicPicker,
  useOpenResource,
} from "@/components/uploads/shared";

/**
 * The Image library tab: your ECGs and imaging, which are resources (from Add resource) with
 * library "ecg" or "imaging". Filter by topic or search; edit a card's type, topics, description
 * and source link in place.
 */
export function ImageLibrary({ topics }: { topics: UploadTopic[] }) {
  const [type, setType] = useState<LibraryKind>("ecg");
  const [topicId, setTopicId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const { data, error } = useUploads();
  const { open, problem, setProblem } = useOpenResource();

  // ?type=imaging opens that library (links from Add resource).
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("type");
    const match = LIBRARIES.find((l) => l.kind === wanted);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the address on arrival
    if (match) setType(match.kind);
  }, []);

  const choose = (kind: LibraryKind) => {
    setType(kind);
    setTopicId(null);
    window.history.replaceState(null, "", `?type=${kind}`);
  };

  const all = useMemo(() => (data ?? []).filter((r) => r.library), [data]);
  const items = all.filter((r) => r.library === type);
  const count = (kind: LibraryKind) => all.filter((r) => r.library === kind).length;

  // The topics this library's items fall under, for the filter.
  const usedTopics = useMemo(() => {
    const seen = new Map<number, UploadTopic>();
    for (const r of items) for (const t of r.topics) seen.set(t.id, t);
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [items]);

  const q = query.trim().toLowerCase();
  const shown = items.filter(
    (r) =>
      (topicId === null || r.topicIds.includes(topicId)) &&
      (!q || [r.title, r.notes, r.url, r.fileName, ...r.topics.map((t) => t.name)].join(" ").toLowerCase().includes(q)),
  );
  const current = LIBRARIES.find((l) => l.kind === type)!;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Library" className="flex gap-1 rounded-md bg-zinc-100 p-1 dark:bg-zinc-950">
          {LIBRARIES.map((l) => (
            <button
              key={l.kind}
              type="button"
              role="tab"
              aria-selected={type === l.kind}
              onClick={() => choose(l.kind)}
              className={`rounded px-4 py-1.5 text-sm font-medium ${
                type === l.kind ? "bg-white shadow-sm dark:bg-zinc-800" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              }`}
            >
              {l.icon} {l.label} {data && <span className="font-normal text-zinc-500">({count(l.kind)})</span>}
            </button>
          ))}
        </div>
        <Link
          href={`/add-resource?library=${type}`}
          className="rounded-md bg-teal-600 px-3 py-2 text-sm font-medium text-white hover:bg-teal-700"
        >
          + Add {type === "ecg" ? "an ECG" : "imaging"}
        </Link>
        <div className="ml-auto flex flex-wrap gap-2">
          {usedTopics.length > 0 && (
            <select
              value={topicId ?? ""}
              onChange={(e) => setTopicId(e.target.value ? Number(e.target.value) : null)}
              aria-label="Filter by topic"
              className="max-w-64 rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            >
              <option value="">All topics</option>
              {usedTopics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          {items.length > 0 && (
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search descriptions"
              aria-label={`Search the ${current.label} library`}
              className="w-56 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
          )}
        </div>
      </div>

      {problem && <p className="text-sm text-rose-600">{problem}</p>}
      {error ? (
        <p className="text-sm text-rose-600">Couldn&apos;t load the library: {error}</p>
      ) : !data ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          No {current.label === "ECG" ? "ECGs" : "imaging"} yet.{" "}
          <Link href={`/add-resource?library=${type}`} className="font-medium text-teal-700 hover:underline dark:text-teal-300">
            Add the first one
          </Link>
          .
        </p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-zinc-500">Nothing matches.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((r) => (
            <LibraryCard key={r.id} resource={r} topics={topics} onOpen={() => open(r)} onError={setProblem} onTopic={setTopicId} />
          ))}
        </ul>
      )}
    </div>
  );
}

function LibraryCard({
  resource: r,
  topics,
  onOpen,
  onError,
  onTopic,
}: {
  resource: UploadedResource;
  topics: UploadTopic[];
  onOpen: () => void;
  onError: (message: string) => void;
  onTopic: (id: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  // A file's source link: links themselves open from the picture.
  const source = r.kind === "file" && r.url ? r.url : null;

  return (
    <li className="group flex flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <ResourcePreview resource={r} onOpen={onOpen} />
      {editing ? (
        <LibraryEditor resource={r} topics={topics} onDone={() => setEditing(false)} />
      ) : (
        <div className="flex-1 space-y-1.5 p-3 text-sm">
          <div className="flex items-start gap-2">
            <button type="button" onClick={onOpen} className="flex-1 text-left font-medium hover:underline">
              {r.title}
            </button>
            {r.status === "inbox" && (
              <Link href="/inbox" className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300" title="Still in your Inbox">
                Inbox
              </Link>
            )}
            {r.containsPii && <PiiBadge />}
          </div>
          {r.topics.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {r.topics.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onTopic(t.id)}
                  title="Show only this topic"
                  className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700 hover:bg-teal-50 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-teal-950"
                >
                  {t.name}
                </button>
              ))}
            </div>
          )}
          {r.notes && <p className="whitespace-pre-wrap text-xs text-zinc-700 dark:text-zinc-300">{r.notes}</p>}
          {source && (
            <a href={source} target="_blank" rel="noopener noreferrer" className="block truncate text-xs text-teal-700 hover:underline dark:text-teal-300">
              🔗 {hostOf(source)}
            </a>
          )}
          <p className="flex items-center gap-3 text-xs text-zinc-500">
            <span className="flex-1">{resourceMeta(r)}</span>
            <button type="button" onClick={() => setEditing(true)} className="hover:text-zinc-900 hover:underline dark:hover:text-zinc-100">
              Edit
            </button>
            <button type="button" onClick={() => void confirmDelete(r, onError)} className="invisible text-zinc-400 hover:text-rose-600 group-hover:visible">
              Delete
            </button>
          </p>
        </div>
      )}
    </li>
  );
}

/** Edit a library item: title, ECG or Imaging, topics, description, source link, PII. */
function LibraryEditor({ resource: r, topics, onDone }: { resource: UploadedResource; topics: UploadTopic[]; onDone: () => void }) {
  const [title, setTitle] = useState(r.title);
  const [library, setLibrary] = useState<LibraryKind | null>(r.library ?? null);
  const [chosen, setChosen] = useState<UploadTopic[]>(r.topics);
  const [notes, setNotes] = useState(r.notes ?? "");
  const [url, setUrl] = useState(r.url ?? "");
  const [pii, setPii] = useState(r.containsPii);
  const [warning, setWarning] = useState<string | null>(null);

  const save = () => {
    const cleaned = url.trim() ? cleanUrl(url) : null;
    if (url.trim() && !cleaned) return setWarning("The link should be a web link (http or https).");
    if (r.kind === "link" && !cleaned) return setWarning("A link needs its URL.");
    if (!library && !confirm("Take it out of the image library? It stays with your other resources.")) return;
    updateResource(r.id, {
      title,
      library,
      topics: chosen,
      notes,
      url: cleaned,
      containsPii: pii,
      // Giving it topics here files it, like Mark sorted in the Inbox.
      ...(r.status === "inbox" && chosen.length > 0 ? { status: "sorted" as const } : {}),
    });
    onDone();
  };

  const label = "mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400";
  return (
    <div className="space-y-3 p-3">
      <div>
        <label className={label} htmlFor={`lib-title-${r.id}`}>
          Title
        </label>
        <input id={`lib-title-${r.id}`} value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
      </div>
      <div>
        <span className={label}>Library</span>
        <LibraryPicker value={library} onChange={setLibrary} />
      </div>
      <div>
        <span className={label}>Topics</span>
        <TopicPicker topics={topics} chosen={chosen} onChange={setChosen} inputClass={inputClass} />
      </div>
      <div>
        <label className={label} htmlFor={`lib-notes-${r.id}`}>
          Description
        </label>
        <textarea id={`lib-notes-${r.id}`} value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={inputClass} />
      </div>
      <div>
        <label className={label} htmlFor={`lib-url-${r.id}`}>
          Link {r.kind !== "link" && "(optional)"}
        </label>
        <input
          id={`lib-url-${r.id}`}
          type="text"
          inputMode="url"
          autoCapitalize="off"
          spellCheck={false}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://…"
          className={inputClass}
        />
      </div>
      <PiiCheckbox checked={pii} onChange={setPii} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} className="rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700">
          Save
        </button>
        <button type="button" onClick={onDone} className="text-sm text-zinc-500 hover:underline">
          Cancel
        </button>
        {warning && <p className="w-full text-sm text-rose-600">{warning}</p>}
      </div>
    </div>
  );
}
