"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { attachPdf, deleteUpload, openUpload, removePdf, uploadBlob, uploadFile } from "@/lib/uploads/client";
import {
  formatDuration,
  hasStoredFile,
  isFileResource,
  isLinkWithFile,
  LIBRARIES,
  LINK_CATEGORIES,
  linkCategoryLabel,
  MAX_UPLOAD_BYTES,
  type FileResource,
  type LibraryKind,
  type LinkCategory,
  type StoredFile,
  type UploadedResource,
  type UploadTopic,
} from "@/lib/uploads/types";
import { ShareButton } from "./ShareButton";
import { VoiceAudio } from "./VoiceAudio";

export const CATEGORY_LABELS: Record<string, string> = {
  presentation: "Presentation",
  must_know: "Must know",
  must_recognise: "Must recognise",
  procedure: "Procedure",
  interpretation: "Interpretation",
  topic: "Topic",
};

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

export const inputClass =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-zinc-700 dark:bg-zinc-900";

/** Type to search the 592 syllabus topics; pick one or more. */
export function TopicPicker({
  topics,
  chosen,
  onChange,
  inputClass,
}: {
  topics: UploadTopic[];
  chosen: UploadTopic[];
  onChange: (topics: UploadTopic[]) => void;
  inputClass: string;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const listId = useId();
  const [active, setActive] = useState(0);
  const q = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!q) return [];
    const words = q.split(/\s+/);
    return topics
      .filter((t) => !chosen.some((c) => c.id === t.id))
      .filter((t) => words.every((w) => `${t.name} ${t.chapter}`.toLowerCase().includes(w)))
      .sort((a, b) => Number(!a.name.toLowerCase().startsWith(q)) - Number(!b.name.toLowerCase().startsWith(q)))
      .slice(0, 12);
  }, [topics, chosen, q]);

  const choose = (t: UploadTopic) => {
    onChange([...chosen, t]);
    setQuery("");
    setActive(0);
  };

  return (
    <div>
      {chosen.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {chosen.map((t) => (
            <span key={t.id} className="flex items-center gap-1 rounded-full bg-teal-50 py-0.5 pl-2.5 pr-1 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-200">
              {t.name}
              <span className="text-xs text-teal-700/70 dark:text-teal-300/70">· {t.chapter}</span>
              <button
                type="button"
                onClick={() => onChange(chosen.filter((c) => c.id !== t.id))}
                aria-label={`Remove ${t.name}`}
                className="rounded-full px-1 hover:bg-teal-100 dark:hover:bg-teal-900"
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, matches.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && matches[active]) {
              e.preventDefault();
              choose(matches[active]);
            }
          }}
          placeholder={chosen.length ? "Add another topic" : "Search topics, e.g. heart failure"}
          aria-label="Search topics"
          role="combobox"
          aria-controls={listId}
          aria-expanded={open && matches.length > 0}
          className={inputClass}
        />
        {open && matches.length > 0 && (
          <ul id={listId} role="listbox" className="absolute z-10 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-zinc-200 bg-white py-1 text-sm shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
            {matches.map((t, i) => (
              <li
                key={t.id}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(t);
                }}
                onMouseEnter={() => setActive(i)}
                className={`cursor-pointer px-3 py-1.5 ${i === active ? "bg-teal-50 dark:bg-teal-950" : ""}`}
              >
                {t.name}
                <span className="ml-2 text-xs text-zinc-500">
                  {t.chapter} · {CATEGORY_LABELS[t.category] ?? t.category}
                </span>
              </li>
            ))}
          </ul>
        )}
        {open && q && matches.length === 0 && (
          <p className="mt-1 text-xs text-zinc-500">No topic matches “{query}”.</p>
        )}
      </div>
    </div>
  );
}

const KIND_ICON = { file: "📄", voice: "🎙️", link: "🔗", podcast: "🎧" } as const;

/** Opens a resource: a file through the Storage SDK, a link or podcast link in a new tab. */
export function useOpenResource() {
  const [problem, setProblem] = useState<string | null>(null);
  const open = (r: UploadedResource) => {
    setProblem(null);
    if (isFileResource(r) || (!r.url && hasStoredFile(r))) {
      openUpload(r).catch((err: unknown) => setProblem(`Couldn't open it: ${err instanceof Error ? err.message : String(err)}`));
    } else if (r.url) {
      window.open(r.url, "_blank", "noopener,noreferrer");
    }
  };
  return { open, problem, setProblem };
}

export const canOpen = (r: UploadedResource) => hasStoredFile(r) || !!r.url;

/** Share a resource out of the app: its file (picture, PDF, voice note) if it has one, else its link. */
export function ResourceShareButton({ resource: r, className }: { resource: UploadedResource; className?: string }) {
  const stored = hasStoredFile(r) ? r : null;
  return (
    <ShareButton
      title={r.title}
      getFile={stored ? () => uploadFile(stored) : undefined}
      url={r.url}
      pii={r.containsPii}
      className={className}
    />
  );
}

/** The top of a resource card: picture, file type, or link / podcast icon. Click to open. */
export function ResourcePreview({ resource, onOpen }: { resource: UploadedResource; onOpen: () => void }) {
  const r = resource;
  if (isFileResource(r) && r.kind === "voice") return <VoiceNotePlayer upload={r} />;
  if (isLinkWithFile(r)) return <LinkWithPdf resource={r} onOpenLink={onOpen} />;
  const body = isFileResource(r) ? (
    r.contentType.startsWith("image/") && r.contentType !== "image/heic" ? (
      <Thumbnail upload={r} />
    ) : (
      <div className="flex h-40 items-center justify-center text-3xl text-zinc-400">{r.contentType === "application/pdf" ? "PDF" : "📄"}</div>
    )
  ) : (
    <div className="flex h-40 flex-col items-center justify-center gap-2 px-4 text-center">
      <span className="text-4xl">{LINK_CATEGORIES.find((c) => c.kind === r.linkCategory)?.icon ?? KIND_ICON[r.kind]}</span>
      {r.kind === "podcast" && r.podcastName && <span className="text-sm font-medium text-zinc-600 dark:text-zinc-300">{r.podcastName}</span>}
      {r.url && <span className="max-w-full truncate text-xs text-zinc-500">{hostOf(r.url)}</span>}
    </div>
  );
  return canOpen(r) ? (
    <button type="button" onClick={onOpen} className="block w-full bg-zinc-100 dark:bg-zinc-950" title={r.url ?? "Open"}>
      {body}
    </button>
  ) : (
    <div className="bg-zinc-100 dark:bg-zinc-950">{body}</div>
  );
}

export function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** "13 Dec 2026 · 1.2 MB · scan.pdf", "13 Dec 2026 · link · nejm.org", ... */
export function resourceMeta(r: UploadedResource) {
  const date = new Date(r.createdAt).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" });
  if (isFileResource(r) && r.kind === "voice")
    return [date, "voice note", r.durationSeconds ? formatDuration(r.durationSeconds) : null, formatSize(r.size)].filter(Boolean).join(" · ");
  if (isFileResource(r)) return `${date} · ${formatSize(r.size)} · ${r.source === "camera" ? "photo" : r.fileName}`;
  if (r.kind === "podcast") return [date, "podcast", r.podcastName, r.episodeName].filter(Boolean).join(" · ");
  return [
    date,
    r.linkCategory ? linkCategoryLabel(r.linkCategory) : "link",
    r.url ? hostOf(r.url) : null,
    hasStoredFile(r) ? `PDF ${formatSize(r.size)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** A link's type: academic article, treatment guidelines or simple how-to (or none). */
export function LinkCategoryPicker({ value, onChange }: { value: LinkCategory | null; onChange: (value: LinkCategory | null) => void }) {
  return (
    <div role="radiogroup" aria-label="Type of link" className="flex flex-wrap gap-1.5">
      {LINK_CATEGORIES.map((c) => (
        <button
          key={c.kind}
          type="button"
          role="radio"
          aria-checked={value === c.kind}
          // Click the chosen one again to clear it.
          onClick={() => onChange(value === c.kind ? null : c.kind)}
          className={`rounded-full border px-3 py-1 text-sm ${
            value === c.kind
              ? "border-teal-600 bg-teal-50 font-medium text-teal-900 dark:border-teal-400 dark:bg-teal-950 dark:text-teal-100"
              : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
          }`}
        >
          {c.icon} {c.label}
        </button>
      ))}
    </div>
  );
}

/** Attach, replace or remove a saved link's PDF. */
export function LinkPdfControl({ resource: r }: { resource: UploadedResource }) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ sent: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const has = hasStoredFile(r);

  const pick = async (file: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) return setError(`That PDF is ${formatSize(file.size)}; the limit is ${formatSize(MAX_UPLOAD_BYTES)}.`);
    setError(null);
    setProgress({ sent: 0, total: file.size });
    try {
      await attachPdf(r, file, (sent, total) => setProgress({ sent, total })).done;
    } catch (err) {
      setError(`Couldn't attach it: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setProgress(null);
    }
  };

  const remove = () => {
    if (!confirm("Remove the PDF from this link? The link stays.")) return;
    if (!r.url) return setError("Add the link's URL first: without it there'd be nothing left.");
    setError(null);
    removePdf(r).catch((err: unknown) => setError(`Couldn't remove it: ${err instanceof Error ? err.message : String(err)}`));
  };

  const button = "text-xs font-medium text-teal-700 hover:underline disabled:opacity-50 dark:text-teal-300";
  return (
    <div className="text-xs">
      <input ref={input} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
      {progress ? (
        <span className="flex items-center gap-2 text-zinc-500">
          <progress value={progress.sent} max={progress.total || 1} className="h-1.5 w-24 accent-teal-600" />
          Uploading PDF…
        </span>
      ) : has ? (
        <span className="flex flex-wrap items-center gap-3 text-zinc-500">
          <span className="min-w-0 truncate">📄 {r.fileName}</span>
          <button type="button" onClick={() => input.current?.click()} className={button}>
            Replace PDF
          </button>
          <button type="button" onClick={remove} className="text-xs text-zinc-500 hover:text-rose-600 hover:underline">
            Remove PDF
          </button>
        </span>
      ) : (
        <button type="button" onClick={() => input.current?.click()} className={button}>
          📄 Attach a PDF
        </button>
      )}
      {error && <p className="mt-1 text-rose-600">{error}</p>}
    </div>
  );
}

/** A link with its PDF attached: open either. */
function LinkWithPdf({ resource: r, onOpenLink }: { resource: StoredFile; onOpenLink: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const category = LINK_CATEGORIES.find((c) => c.kind === r.linkCategory);
  const button = "rounded-full border border-zinc-300 bg-white px-3 py-1 text-sm font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800";
  return (
    <div className="flex h-40 flex-col items-center justify-center gap-2 bg-zinc-100 px-4 text-center dark:bg-zinc-950">
      <span className="text-4xl">{category?.icon ?? "🔗"}</span>
      <div className="flex flex-wrap justify-center gap-2">
        {r.url && (
          <button type="button" onClick={onOpenLink} className={button} title={r.url}>
            🔗 {hostOf(r.url)}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setError(null);
            openUpload(r).catch((err: unknown) => setError(`Couldn't open it: ${err instanceof Error ? err.message : String(err)}`));
          }}
          className={button}
        >
          📄 PDF
        </button>
      </div>
      {error && <span className="text-xs text-rose-600">{error}</span>}
    </div>
  );
}

/** Choose whether a resource goes in the ECG or Imaging library, or neither. */
export function LibraryPicker({ value, onChange }: { value: LibraryKind | null; onChange: (value: LibraryKind | null) => void }) {
  const options: { kind: LibraryKind | null; label: string }[] = [
    { kind: null, label: "Not in the library" },
    ...LIBRARIES.map((l) => ({ kind: l.kind, label: `${l.icon} ${l.label}` })),
  ];
  return (
    <div role="radiogroup" aria-label="Image library" className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.kind ?? "none"}
          type="button"
          role="radio"
          aria-checked={value === o.kind}
          onClick={() => onChange(o.kind)}
          className={`rounded-full border px-3 py-1 text-sm ${
            value === o.kind
              ? "border-teal-600 bg-teal-50 font-medium text-teal-900 dark:border-teal-400 dark:bg-teal-950 dark:text-teal-100"
              : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** The "Share with the community" tick box. Not allowed with PII. */
export function ShareCheckbox({ checked, onChange, pii }: { checked: boolean; onChange: (value: boolean) => void; pii: boolean }) {
  const on = checked && !pii;
  return (
    <label className={`flex items-start gap-2 rounded-md border px-3 py-2 ${on ? "border-teal-300 bg-teal-50 dark:border-teal-900 dark:bg-teal-950/40" : "border-zinc-200 dark:border-zinc-800"} ${pii ? "opacity-60" : ""}`}>
      <input type="checkbox" checked={on} disabled={pii} onChange={(e) => onChange(e.target.checked)} className="mt-1 accent-teal-600" />
      <span>
        <span className={`text-sm font-medium ${on ? "text-teal-800 dark:text-teal-200" : ""}`}>🌍 Share with the community</span>
        <span className="block text-xs text-zinc-500">
          {pii
            ? "Things with PII can't be shared. Remove the patient details (crop or cover them) and untick Contains PII first."
            : "Everyone with access to the app can see it in the community Image library, with your name. You can stop sharing any time."}
        </span>
      </span>
    </label>
  );
}

/** The "Contains PII" tick box. */
export function PiiCheckbox({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className={`flex items-start gap-2 rounded-md border px-3 py-2 ${checked ? "border-rose-300 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40" : "border-zinc-200 dark:border-zinc-800"}`}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 accent-rose-600" />
      <span>
        <span className={`text-sm font-medium ${checked ? "text-rose-700 dark:text-rose-300" : ""}`}>Contains PII</span>
        <span className="block text-xs text-zinc-500">
          Tick if it has personally identifiable information: a patient&apos;s name, ID or folder number, date of birth,
          face, address… It&apos;s saved with the resource so it can be handled carefully.
        </span>
      </span>
    </label>
  );
}

export function PiiBadge() {
  return (
    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-950 dark:text-rose-300" title="Contains personally identifiable information">
      PII
    </span>
  );
}

/** Ask, then delete a resource (and its file). */
export async function confirmDelete(r: UploadedResource, onError: (message: string) => void) {
  if (!confirm(`Delete “${r.title}”?${hasStoredFile(r) ? " The file is deleted too." : ""}`)) return;
  await deleteUpload(r).catch((err: unknown) => onError(`Couldn't delete it: ${err instanceof Error ? err.message : String(err)}`));
}

/**
 * A voice note's player. The recording is read through the Storage SDK with your sign-in (no
 * public link), only when you press play.
 */
function VoiceNotePlayer({ upload }: { upload: FileResource }) {
  const [state, setState] = useState<{ url?: string; loading?: boolean; error?: string }>({});
  const url = state.url;
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const load = () => {
    setState({ loading: true });
    uploadBlob(upload).then(
      (blob) => setState({ url: URL.createObjectURL(blob) }),
      (err: unknown) => setState({ error: `Couldn't load it: ${err instanceof Error ? err.message : String(err)}` }),
    );
  };

  return (
    <div className="flex h-40 flex-col items-center justify-center gap-3 bg-zinc-100 px-4 text-center dark:bg-zinc-950">
      <span className="text-4xl" aria-hidden>
        🎙️
      </span>
      {url ? (
        <VoiceAudio src={url} autoPlay />
      ) : (
        <button
          type="button"
          onClick={load}
          disabled={state.loading}
          className="rounded-full bg-teal-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-60"
        >
          {state.loading ? "Loading…" : `▶ Play${upload.durationSeconds ? ` (${formatDuration(upload.durationSeconds)})` : ""}`}
        </button>
      )}
      {state.error && <span className="text-xs text-rose-600">{state.error}</span>}
    </div>
  );
}

/** An image upload's picture, read through the Storage SDK with your sign-in (no public link). */
function Thumbnail({ upload }: { upload: FileResource }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    let made: string | null = null;
    // Load only once it's near the screen.
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        uploadBlob(upload).then(
          (blob) => {
            if (!live) return;
            made = URL.createObjectURL(blob);
            setUrl(made);
          },
          () => live && setFailed(true),
        );
      },
      { rootMargin: "300px" },
    );
    if (box.current) observer.observe(box.current);
    return () => {
      live = false;
      observer.disconnect();
      if (made) URL.revokeObjectURL(made);
    };
  }, [upload]);

  return (
    <div ref={box} className="flex h-40 w-full items-center justify-center text-sm text-zinc-400">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a private file read with your sign-in
        <img src={url} alt={upload.title} className="h-40 w-full object-cover" />
      ) : failed ? (
        "Couldn’t load the picture"
      ) : (
        "…"
      )}
    </div>
  );
}
