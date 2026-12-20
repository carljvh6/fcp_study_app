"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAuth, useIsOwner } from "@/components/auth/AuthGate";
import { removeFromCommunity, useCommunity, type CommunityItem } from "@/lib/community/client";
import { updateResource, useUploads } from "@/lib/uploads/client";
import { AHA_ALGORITHMS } from "@/lib/aha/algorithms";
import {
  canShare,
  cleanUrl,
  inImageLibrary,
  isImageFile,
  LIBRARIES,
  type LibraryKind,
  type LinkCategory,
  type UploadedResource,
  type UploadTopic,
} from "@/lib/uploads/types";
import {
  confirmDelete,
  hostOf,
  inputClass,
  LibraryPicker,
  LinkCategoryPicker,
  LinkPdfControl,
  PiiBadge,
  PiiCheckbox,
  ResourcePreview,
  ResourceShareButton,
  resourceMeta,
  ShareCheckbox,
  TopicPicker,
  useOpenResource,
} from "@/components/uploads/shared";

type View = "mine" | "community";
/** "all", one library, or "other": pictures you didn't put in the ECG, Imaging or Algorithm library. */
type Filter = "all" | LibraryKind | "other";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  ...LIBRARIES.map((l) => ({ key: l.kind as Filter, label: `${l.icon} ${l.label}` })),
  { key: "other", label: "🖼️ Other images" },
];

const matchesFilter = (r: UploadedResource, filter: Filter) =>
  filter === "all" ? true : filter === "other" ? !r.library : r.library === filter;

/**
 * The Image library tab. "My images": every picture you've uploaded plus anything you put in the
 * ECG or Imaging library. "Community": what everyone has shared. Filter by library and topic, or
 * search; edit your own items in place.
 */
export function ImageLibrary({ topics }: { topics: UploadTopic[] }) {
  const [view, setView] = useState<View>("mine");
  const [filter, setFilter] = useState<Filter>("all");
  const [topicId, setTopicId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const mine = useUploads();
  const community = useCommunity();
  const { open, problem, setProblem } = useOpenResource();

  // ?type=ecg and ?view=community (links from Add resource).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const type = params.get("type");
    /* eslint-disable react-hooks/set-state-in-effect -- read once from the address on arrival */
    if (params.get("view") === "community") setView("community");
    if (FILTERS.some((f) => f.key === type)) setFilter(type as Filter);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const go = (nextView: View, nextFilter: Filter) => {
    setView(nextView);
    setFilter(nextFilter);
    setTopicId(null);
    const params = new URLSearchParams();
    if (nextView === "community") params.set("view", "community");
    if (nextFilter !== "all") params.set("type", nextFilter);
    window.history.replaceState(null, "", params.size ? `?${params}` : window.location.pathname);
  };

  const live = view === "mine" ? mine : community;
  const pool = useMemo(
    () => (view === "mine" ? (mine.data ?? []).filter(inImageLibrary) : (community.data ?? [])) as (UploadedResource | CommunityItem)[],
    [view, mine.data, community.data],
  );
  const items = pool.filter((r) => matchesFilter(r, filter));
  const count = (f: Filter) => pool.filter((r) => matchesFilter(r, f)).length;

  // The topics these items fall under, for the filter.
  const usedTopics = useMemo(() => {
    const seen = new Map<number, UploadTopic>();
    for (const r of items) for (const t of r.topics) seen.set(t.id, t);
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [items]);

  const q = query.trim().toLowerCase();
  const shown = items.filter(
    (r) =>
      (topicId === null || r.topicIds.includes(topicId)) &&
      (!q ||
        [r.title, r.notes, r.url, r.fileName, "ownerName" in r ? r.ownerName : null, ...r.topics.map((t) => t.name)]
          .join(" ")
          .toLowerCase()
          .includes(q)),
  );
  const addHref = `/add-resource${filter === "all" || filter === "other" ? "" : `?library=${filter}`}`;
  const tab = (active: boolean) =>
    `rounded px-3 py-1.5 text-sm font-medium ${
      active ? "bg-white shadow-sm dark:bg-zinc-800" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
    }`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Whose images" className="flex gap-1 rounded-md bg-zinc-100 p-1 dark:bg-zinc-950">
          <button type="button" role="tab" aria-selected={view === "mine"} onClick={() => go("mine", filter)} className={tab(view === "mine")}>
            👤 My images
          </button>
          <button type="button" role="tab" aria-selected={view === "community"} onClick={() => go("community", filter)} className={tab(view === "community")}>
            🌍 Community
          </button>
        </div>
        <Link href={addHref} className="rounded-md bg-teal-600 px-3 py-2 text-sm font-medium text-white hover:bg-teal-700">
          + Add {filter === "ecg" ? "an ECG" : filter === "imaging" ? "imaging" : filter === "algorithm" ? "an algorithm" : "an image"}
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Library" className="flex flex-wrap gap-1 rounded-md bg-zinc-100 p-1 dark:bg-zinc-950">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" role="tab" aria-selected={filter === f.key} onClick={() => go(view, f.key)} className={tab(filter === f.key)}>
              {f.label} {live.data && <span className="font-normal text-zinc-500">({count(f.key)})</span>}
            </button>
          ))}
        </div>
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
              aria-label="Search the image library"
              className="w-56 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
          )}
        </div>
      </div>

      {(filter === "all" || filter === "algorithm") && (
        <Link
          href="/algorithms"
          className="flex flex-wrap items-baseline gap-x-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm hover:border-teal-500 dark:border-teal-900 dark:bg-teal-950"
        >
          <span className="font-medium">🧭 AHA resuscitation algorithms (2025)</span>
          <span className="text-zinc-600 dark:text-zinc-400">
            All {AHA_ALGORITHMS.length} adult, special-circumstance, pediatric and neonatal charts, opened from cpr.heart.org →
          </span>
        </Link>
      )}

      {problem && <p className="text-sm text-rose-600">{problem}</p>}
      {live.error ? (
        <p className="text-sm text-rose-600">Couldn&apos;t load the library: {live.error}</p>
      ) : !live.data ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          {view === "community" ? (
            <>Nothing shared here yet. Tick “Share with the community” when you add an image, or on one of yours.</>
          ) : (
            <>
              Nothing here yet.{" "}
              <Link href={addHref} className="font-medium text-teal-700 hover:underline dark:text-teal-300">
                Add one
              </Link>
              .
            </>
          )}
        </p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-zinc-500">Nothing matches.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((r) =>
            "ownerUid" in r ? (
              <CommunityCard key={r.id} item={r} onOpen={() => open(r)} onTopic={setTopicId} />
            ) : (
              <LibraryCard key={r.id} resource={r} topics={topics} onOpen={() => open(r)} onError={setProblem} onTopic={setTopicId} />
            ),
          )}
        </ul>
      )}
    </div>
  );
}

function TopicChips({ resource: r, onTopic }: { resource: UploadedResource; onTopic: (id: number) => void }) {
  if (r.topics.length === 0) return null;
  return (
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
  );
}

function LibraryBadge({ resource: r }: { resource: UploadedResource }) {
  const lib = LIBRARIES.find((l) => l.kind === r.library);
  if (!lib) return null;
  return <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">{lib.icon} {lib.label}</span>;
}

/** Someone's shared item. Yours can be unshared here; the app's owner can take anything down. */
function CommunityCard({ item: r, onOpen, onTopic }: { item: CommunityItem; onOpen: () => void; onTopic: (id: number) => void }) {
  const { user } = useAuth();
  const isOwner = useIsOwner();
  const yours = user?.uid === r.ownerUid;
  const source = r.kind === "file" && r.url ? r.url : null;
  const date = new Date(r.sharedAt).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" });

  const remove = () => {
    if (yours) {
      if (confirm(`Stop sharing “${r.title}”? It stays in your own library.`)) updateResource(r.id, { shared: false }, { ...r, shared: true });
    } else if (confirm(`Take “${r.title}” out of the community library? It stays in ${r.ownerName ?? "their"}'s own library.`)) {
      removeFromCommunity(r.id);
    }
  };

  return (
    <li className="group flex flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <ResourcePreview resource={r} onOpen={onOpen} />
      <div className="flex-1 space-y-1.5 p-3 text-sm">
        <div className="flex items-start gap-2">
          <button type="button" onClick={onOpen} className="flex-1 text-left font-medium hover:underline">
            {r.title}
          </button>
          <LibraryBadge resource={r} />
        </div>
        <TopicChips resource={r} onTopic={onTopic} />
        {r.notes && <p className="whitespace-pre-wrap text-xs text-zinc-700 dark:text-zinc-300">{r.notes}</p>}
        {source && (
          <a href={source} target="_blank" rel="noopener noreferrer" className="block truncate text-xs text-teal-700 hover:underline dark:text-teal-300">
            🔗 {hostOf(source)}
          </a>
        )}
        <p className="flex flex-wrap items-center gap-3 text-xs text-zinc-500">
          <span className="flex-1">
            Shared by {yours ? "you" : (r.ownerName ?? "someone")} · {date}
          </span>
          <ResourceShareButton resource={r} />
          {(yours || isOwner) && (
            <button type="button" onClick={remove} className="invisible text-zinc-400 hover:text-rose-600 group-hover:visible">
              {yours ? "Stop sharing" : "Remove"}
            </button>
          )}
        </p>
      </div>
    </li>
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
            <LibraryBadge resource={r} />
            {r.shared && (
              <span className="rounded bg-teal-100 px-1.5 py-0.5 text-[11px] font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-300" title="Shared with the community">
                🌍
              </span>
            )}
            {r.status === "inbox" && (
              <Link href="/inbox" className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300" title="Still in your Inbox">
                Inbox
              </Link>
            )}
            {r.containsPii && <PiiBadge />}
          </div>
          <TopicChips resource={r} onTopic={onTopic} />
          {r.notes && <p className="whitespace-pre-wrap text-xs text-zinc-700 dark:text-zinc-300">{r.notes}</p>}
          {source && (
            <a href={source} target="_blank" rel="noopener noreferrer" className="block truncate text-xs text-teal-700 hover:underline dark:text-teal-300">
              🔗 {hostOf(source)}
            </a>
          )}
          <p className="flex flex-wrap items-center gap-3 text-xs text-zinc-500">
            <span className="flex-1">{resourceMeta(r)}</span>
            <ResourceShareButton resource={r} />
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
  const [shared, setShared] = useState(!!r.shared);
  const [linkCategory, setLinkCategory] = useState<LinkCategory | null>(r.linkCategory ?? null);
  const [warning, setWarning] = useState<string | null>(null);

  const save = () => {
    const cleaned = url.trim() ? cleanUrl(url) : null;
    if (url.trim() && !cleaned) return setWarning("The link should be a web link (http or https).");
    if (r.kind === "link" && !cleaned && !r.storagePath) return setWarning("A link needs its URL (or a PDF).");
    if (!library && !isImageFile(r) && !confirm("Take it out of the image library? It stays with your other resources.")) return;
    updateResource(r.id, {
      title,
      library,
      topics: chosen,
      notes,
      url: cleaned,
      containsPii: pii,
      shared: shared && !pii,
      ...(r.kind === "link" ? { linkCategory } : {}),
      // Giving it topics here files it, like Mark sorted in the Inbox.
      ...(r.status === "inbox" && chosen.length > 0 ? { status: "sorted" as const } : {}),
    }, r);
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
      {r.kind === "link" && (
        <div>
          <span className={label}>Type of link</span>
          <LinkCategoryPicker value={linkCategory} onChange={setLinkCategory} />
          <div className="mt-2">
            <LinkPdfControl resource={r} />
          </div>
        </div>
      )}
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
      {canShare({ kind: r.kind, containsPii: false }) && <ShareCheckbox checked={shared} onChange={setShared} pii={pii} />}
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
