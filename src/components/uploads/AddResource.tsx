"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import type { UploadTask } from "firebase/storage";
import { useIsVisitor } from "@/components/auth/AuthGate";
import { addFeatureRequest } from "@/lib/feature-requests/client";
import { saveNote, startUpload, useUploads, type UploadInput } from "@/lib/uploads/client";
import { cleanUrl, LIBRARIES, LINK_CATEGORIES, libraryLabel, MAX_UPLOAD_BYTES, type LibraryKind, type LinkCategory, type UploadedResource, type UploadTopic } from "@/lib/uploads/types";
import { VoiceRecorder, type Recording } from "./VoiceRecorder";
import {
  confirmDelete,
  formatSize,
  inputClass,
  LibraryPicker,
  LinkCategoryPicker,
  LinkPdfControl,
  PiiBadge,
  PiiCheckbox,
  ResourcePreview,
  ResourceShareButton,
  ShareCheckbox,
  resourceMeta,
  TopicPicker,
  useOpenResource,
} from "./shared";

type Kind = "file" | "voice" | "link" | "podcast" | "feature";
type Picked = { file: File; source: "file" | "camera" };

const KINDS: { kind: Kind; label: string }[] = [
  { kind: "file", label: "📄 File or photo" },
  { kind: "voice", label: "🎙️ Voice note" },
  { kind: "link", label: "🔗 Link" },
  { kind: "podcast", label: "🎧 Podcast" },
  { kind: "feature", label: "💡 Feature request" },
];

/**
 * The Add resource tab: a quick form for a file or photo, a voice note, a link or a podcast (topics optional:
 * without them it goes to your Inbox to sort later), and the resources you've filed.
 */
export function AddResource({ topics }: { topics: UploadTopic[] }) {
  // Visitors (no Google account) can't upload files or use the image library: links, podcasts and feature requests only.
  const visitor = useIsVisitor();
  const kinds = visitor ? KINDS.filter((k) => k.kind !== "file" && k.kind !== "voice") : KINDS;
  const [chosenKind, setKind] = useState<Kind>("file");
  const kind = kinds.some((k) => k.kind === chosenKind) ? chosenKind : kinds[0].kind;
  const [picked, setPicked] = useState<Picked | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const [voice, setVoice] = useState<Recording | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  // Bumped after saving, so the recorder starts over.
  const [recorderKey, setRecorderKey] = useState(0);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [url, setUrl] = useState("");
  const [podcastName, setPodcastName] = useState("");
  const [episodeName, setEpisodeName] = useState("");
  const [chosen, setChosen] = useState<UploadTopic[]>([]);
  const [showTopics, setShowTopics] = useState(false);
  const [pii, setPii] = useState(false);
  const [library, setLibrary] = useState<LibraryKind | null>(null);
  const [shared, setShared] = useState(false);
  const [linkCategory, setLinkCategory] = useState<LinkCategory | null>(null);
  // A PDF attached to a link (the article or guideline itself).
  const [linkPdf, setLinkPdf] = useState<File | null>(null);
  const pdfInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ sent: number; total: number } | null>(null);
  const task = useRef<UploadTask | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string; inbox?: boolean; library?: LibraryKind | null; shared?: boolean } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const phoneCamera = useRef<HTMLInputElement>(null);

  // ?library=ecg (from the Image library tab's "Add" buttons) starts a file for that library;
  // ?link=guideline (from the Treatment guidelines tab) starts a link of that type.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const match = LIBRARIES.find((l) => l.kind === params.get("library"));
    const linkType = LINK_CATEGORIES.find((c) => c.kind === params.get("link"));
    /* eslint-disable react-hooks/set-state-in-effect -- read once from the address on arrival */
    if (match) setLibrary(match.kind);
    if (linkType) {
      setKind("link");
      setLinkCategory(linkType.kind);
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  // A preview of the picked image.
  useEffect(() => {
    if (!picked || !picked.file.type.startsWith("image/")) return;
    const objectUrl = URL.createObjectURL(picked.file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- object URL has to be made and revoked here
    setPreview(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
      setPreview(null);
    };
  }, [picked]);

  const pick = (file: File | undefined, source: Picked["source"]) => {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      setMessage({ ok: false, text: `That file is ${formatSize(file.size)}; the limit is ${formatSize(MAX_UPLOAD_BYTES)}.` });
      return;
    }
    setMessage(null);
    setPicked({ file, source });
    if (!title) setTitle(source === "camera" ? "" : file.name.replace(/\.[^.]+$/, ""));
  };

  const takePhoto = () => {
    // Phones and tablets: the browser's own camera screen. Elsewhere: a camera view in the page.
    const touch = window.matchMedia("(pointer: coarse)").matches;
    if (touch || !navigator.mediaDevices?.getUserMedia) phoneCamera.current?.click();
    else setCamera(true);
  };

  const reset = () => {
    setPicked(null);
    setVoice(null);
    setRecorderKey((k) => k + 1);
    setTitle("");
    setNotes("");
    setUrl("");
    setPodcastName("");
    setEpisodeName("");
    setChosen([]);
    setShowTopics(false);
    setPii(false);
    setLibrary(null);
    setShared(false);
    setLinkCategory(null);
    setLinkPdf(null);
    if (pdfInput.current) pdfInput.current.value = "";
    if (fileInput.current) fileInput.current.value = "";
    if (phoneCamera.current) phoneCamera.current.value = "";
  };

  const linkUrl = url.trim() ? cleanUrl(url) : null;
  // Files and links can go in the ECG or Imaging library.
  const canLibrary = !visitor && (kind === "file" || kind === "link");
  const inLibraryKind = canLibrary ? library : null;
  // Files and links can be shared with the community (not with PII).
  const share = canLibrary && shared && !pii;
  const problem =
    kind === "feature"
      ? !title.trim() && "Say what the app should do."
      : kind === "voice"
      ? voiceBusy
        ? "Stop the recording first."
        : !voice && "Record a voice note first."
      : kind === "file"
      ? !picked
        ? "Choose a file or take a photo."
        : library && url.trim() && !linkUrl && "The link should be a web link (http or https)."
      : kind === "link"
        ? !url.trim()
          ? !linkPdf && "Paste the link or attach a PDF."
          : !linkUrl && "That doesn't look like a web link (http or https)."
        : !podcastName.trim()
          ? "Give the podcast's name."
          : url.trim() && !linkUrl && "The episode link should be a web link (http or https).";

  const saved = (name: string) => {
    const inbox = chosen.length === 0 || kind === "feature";
    const inLibrary =
      (inLibraryKind ? ` It's in the ${libraryLabel(inLibraryKind)} library.` : "") + (share ? " Shared with the community." : "");
    const text =
      kind === "feature"
        ? `Saved your feature request “${name}”. It's under Feature requests in the Inbox.`
        : inbox
          ? `Saved “${name}” to your Inbox to sort later.${inLibrary}`
          : `Saved “${name}”.${inLibrary}`;
    setMessage({ ok: true, inbox, library: inLibraryKind, shared: share, text });
    reset();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (problem) {
      setMessage({ ok: false, text: problem });
      return;
    }
    setMessage(null);
    if (kind === "feature") {
      addFeatureRequest(title, notes);
      saved(title.trim());
      return;
    }
    if (kind === "voice") {
      if (!voice) return;
      const stamp = new Date();
      const shownTitle =
        title.trim() ||
        `Voice note, ${stamp.toLocaleString("en-ZA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;
      const fileName = `voice-${stamp.toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${voice.extension}`;
      await upload({ kind: "voice", durationSeconds: voice.seconds, file: voice.blob, fileName, source: "file" }, shownTitle);
      return;
    }
    if (kind === "link" && linkPdf) {
      await upload(
        { kind: "link", file: linkPdf, fileName: linkPdf.name || "document.pdf", source: "file", library: inLibraryKind, url: linkUrl, shared: share, linkCategory },
        title.trim() || linkPdf.name.replace(/\.pdf$/i, "") || linkUrl || "PDF",
      );
      return;
    }
    if (kind !== "file") {
      const name = title.trim() || (kind === "podcast" ? [podcastName.trim(), episodeName.trim()].filter(Boolean).join(": ") : linkUrl ?? "");
      saveNote({ kind, title, notes, url: linkUrl, podcastName, episodeName, containsPii: pii, topics: chosen, library: inLibraryKind, shared: share, linkCategory });
      saved(name);
      return;
    }
    if (!picked) return;
    await upload(
      {
        file: picked.file,
        fileName: picked.file.name || (picked.source === "camera" ? "photo.jpg" : "file"),
        source: picked.source,
        library: inLibraryKind,
        url: inLibraryKind ? linkUrl : null,
        shared: share,
      },
      title.trim() || picked.file.name,
    );
  };

  /** Upload a file, photo or voice note, with progress, then save its details. */
  const upload = async (
    what: Pick<UploadInput, "kind" | "durationSeconds" | "file" | "fileName" | "source" | "library" | "url" | "shared" | "linkCategory">,
    shownTitle: string,
  ) => {
    setBusy(true);
    setProgress({ sent: 0, total: what.file.size });
    try {
      const started = startUpload(
        { ...what, title: shownTitle, notes, containsPii: pii, topics: chosen },
        (sent, total) => setProgress({ sent, total }),
      );
      task.current = started.task;
      await started.done;
      saved(shownTitle);
    } catch (err) {
      const cancelled = (err as { code?: string })?.code === "storage/canceled";
      setMessage({ ok: false, text: cancelled ? "Upload cancelled." : err instanceof Error ? err.message : "Couldn't save it." });
    } finally {
      task.current = null;
      setProgress(null);
      setBusy(false);
    }
  };

  const label = "mb-1 block text-sm font-medium";
  const optional = <span className="font-normal text-zinc-500">(optional)</span>;

  return (
    <div className="space-y-10">
      <form onSubmit={submit} className="max-w-3xl space-y-5 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <div role="tablist" aria-label="What to add" className="flex flex-wrap gap-1 rounded-md bg-zinc-100 p-1 dark:bg-zinc-950">
          {kinds.map((k) => (
            <button
              key={k.kind}
              type="button"
              role="tab"
              aria-selected={kind === k.kind}
              onClick={() => {
                setKind(k.kind);
                setMessage(null);
              }}
              className={`flex-1 rounded px-3 py-1.5 text-sm font-medium ${
                kind === k.kind ? "bg-white shadow-sm dark:bg-zinc-800" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              }`}
            >
              {k.label}
            </button>
          ))}
        </div>

        {canLibrary && (
          <div>
            <span className={label}>Image library</span>
            <LibraryPicker value={library} onChange={setLibrary} />
          </div>
        )}

        {kind === "file" && (
          <div>
            <span className={label}>File or photo</span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                📄 Upload a file
              </button>
              <button
                type="button"
                onClick={takePhoto}
                className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                📷 Take a picture
              </button>
              <input ref={fileInput} type="file" className="hidden" onChange={(e) => pick(e.target.files?.[0], "file")} />
              <input
                ref={phoneCamera}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => pick(e.target.files?.[0], "camera")}
              />
            </div>
            {picked && (
              <div className="mt-3 flex items-start gap-3 rounded-md bg-zinc-50 p-3 text-sm dark:bg-zinc-950">
                {/* eslint-disable-next-line @next/next/no-img-element -- local preview of a picked file */}
                {preview && <img src={preview} alt="Preview" className="h-28 w-auto rounded border border-zinc-200 object-contain dark:border-zinc-800" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{picked.file.name}</p>
                  <p className="text-xs text-zinc-500">
                    {picked.file.type || "unknown type"} · {formatSize(picked.file.size)} · {picked.source === "camera" ? "photo" : "file"}
                  </p>
                </div>
                <button type="button" onClick={() => setPicked(null)} className="text-xs text-zinc-500 hover:text-rose-600">
                  Remove
                </button>
              </div>
            )}
          </div>
        )}

        {kind === "voice" && (
          <div>
            <span className={label}>Voice note</span>
            <VoiceRecorder key={recorderKey} onChange={setVoice} onBusy={setVoiceBusy} />
          </div>
        )}

        {kind === "podcast" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="resource-podcast" className={label}>
                Podcast
              </label>
              <input id="resource-podcast" value={podcastName} onChange={(e) => setPodcastName(e.target.value)} placeholder="e.g. The Curbsiders" className={inputClass} />
            </div>
            <div>
              <label htmlFor="resource-episode" className={label}>
                Episode {optional}
              </label>
              <input id="resource-episode" value={episodeName} onChange={(e) => setEpisodeName(e.target.value)} placeholder="e.g. #412 Hyponatraemia" className={inputClass} />
            </div>
          </div>
        )}

        {kind === "link" && (
          <div>
            <span className={label}>Type of link {optional}</span>
            <LinkCategoryPicker value={linkCategory} onChange={setLinkCategory} />
          </div>
        )}

        {(kind === "link" || kind === "podcast" || (kind === "file" && library)) && (
          <div>
            <label htmlFor="resource-url" className={label}>
              {kind === "link" ? (linkPdf ? <>Link {optional}</> : "Link") : kind === "file" ? <>Link to the source {optional}</> : <>Link to the episode {optional}</>}
            </label>
            <input
              id="resource-url"
              // Not type="url": the browser would refuse "www.example.com"; cleanUrl adds https://.
              type="text"
              inputMode="url"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="e.g. www.nejm.org/… or https://…"
              className={inputClass}
            />
          </div>
        )}

        {kind === "link" && !visitor && (
          <div>
            <span className={label}>PDF {optional}</span>
            <input
              ref={pdfInput}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > MAX_UPLOAD_BYTES) {
                  setMessage({ ok: false, text: `That PDF is ${formatSize(file.size)}; the limit is ${formatSize(MAX_UPLOAD_BYTES)}.` });
                  return;
                }
                setMessage(null);
                setLinkPdf(file);
                if (!title) setTitle(file.name.replace(/\.pdf$/i, ""));
              }}
            />
            {linkPdf ? (
              <div className="flex items-center gap-3 rounded-md bg-zinc-50 p-3 text-sm dark:bg-zinc-950">
                <span className="text-lg">📄</span>
                <span className="min-w-0 flex-1 truncate">
                  {linkPdf.name} <span className="text-xs text-zinc-500">· {formatSize(linkPdf.size)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setLinkPdf(null);
                    if (pdfInput.current) pdfInput.current.value = "";
                  }}
                  className="text-xs text-zinc-500 hover:text-rose-600"
                >
                  Remove
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => pdfInput.current?.click()}
                className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                📄 Attach a PDF
              </button>
            )}
          </div>
        )}

        <div>
          <label htmlFor="resource-title" className={label}>
            {kind === "feature" ? "What should the app do?" : <>Title {optional}</>}
          </label>
          <input
            id="resource-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              kind === "file"
                ? "e.g. ECG: anterior STEMI"
                : kind === "voice"
                  ? "Defaults to “Voice note” and the date"
                : kind === "link"
                  ? "e.g. ESC heart failure guideline 2023"
                  : kind === "podcast"
                    ? "Defaults to the podcast and episode"
                    : "e.g. Show my uploads in the topic boxes"
            }
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="resource-notes" className={label}>
            {kind === "feature" ? "Details" : inLibraryKind ? "Description" : "Notes"} {optional}
          </label>
          <textarea
            id="resource-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={kind === "feature" ? 5 : 3}
            placeholder={
              kind === "feature"
                ? "Why you want it, where in the app, how it should work…"
                : inLibraryKind === "ecg"
                  ? "e.g. Sinus rhythm, ST elevation V1–V4 with reciprocal inferior depression"
                  : inLibraryKind === "imaging"
                    ? "e.g. CXR: bilateral hilar lymphadenopathy, clear lung fields"
                    : inLibraryKind === "algorithm"
                      ? "e.g. ESC 2023 approach to acute heart failure: congestion and perfusion"
                      : undefined
            }
            className={inputClass}
          />
        </div>

        {kind !== "feature" && (
        <div>
          {showTopics || chosen.length > 0 ? (
            <>
              <span className={label}>Topics it falls under {optional}</span>
              <TopicPicker topics={topics} chosen={chosen} onChange={setChosen} inputClass={inputClass} />
            </>
          ) : (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              No topics needed now: it goes to your <Link href="/inbox" className="font-medium text-teal-700 hover:underline dark:text-teal-300">Inbox</Link> to sort later.{" "}
              <button type="button" onClick={() => setShowTopics(true)} className="font-medium text-teal-700 hover:underline dark:text-teal-300">
                Add topics now
              </button>
            </p>
          )}
        </div>
        )}

        {kind !== "feature" && <PiiCheckbox checked={pii} onChange={setPii} />}

        {canLibrary && <ShareCheckbox checked={shared} onChange={setShared} pii={pii} />}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={busy || (kind === "voice" && voiceBusy)}
            className="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {busy ? "Saving…" : kind === "feature" ? "Save request" : chosen.length > 0 ? "Save resource" : "Save to Inbox"}
          </button>
          {progress && (
            <span className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
              <progress value={progress.sent} max={progress.total || 1} className="h-2 w-32 accent-teal-600" />
              {formatSize(progress.sent)} of {formatSize(progress.total)}
              <button type="button" onClick={() => task.current?.cancel()} className="text-zinc-500 hover:underline">
                Cancel
              </button>
            </span>
          )}
          {message && (
            <p className={`text-sm ${message.ok ? "text-teal-700 dark:text-teal-300" : "text-rose-600"}`}>
              {message.text}
              {(message.library || message.shared) && (
                <>
                  {" "}
                  <Link href={message.shared ? "/library?view=community" : `/library?type=${message.library}`} className="font-medium underline">
                    Open library
                  </Link>
                </>
              )}
              {message.inbox && (
                <>
                  {" "}
                  <Link href="/inbox" className="font-medium underline">
                    Open Inbox
                  </Link>
                </>
              )}
            </p>
          )}
        </div>
      </form>

      <SortedList />

      {camera && (
        <CameraDialog
          onClose={() => setCamera(false)}
          onPhoto={(file) => {
            setCamera(false);
            pick(file, "camera");
          }}
          onUnavailable={() => {
            setCamera(false);
            phoneCamera.current?.click();
          }}
        />
      )}
    </div>
  );
}

/** Resources you've filed (the Inbox has the rest). */
function SortedList() {
  const { data, error } = useUploads();
  const sorted = (data ?? []).filter((u) => u.status === "sorted");
  const inboxCount = (data ?? []).length - sorted.length;
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const { open, problem, setProblem } = useOpenResource();
  const q = query.trim().toLowerCase();
  const shown = sorted.filter(
    (u) =>
      !q ||
      [u.title, u.notes, u.fileName, u.url, u.podcastName, u.episodeName, ...u.topics.map((t) => t.name)]
        .join(" ")
        .toLowerCase()
        .includes(q),
  );

  const remove = (u: UploadedResource) => startTransition(() => confirmDelete(u, setProblem));

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="flex-1 text-lg font-semibold">
          Your resources <span className="text-sm font-normal text-zinc-500">({sorted.length})</span>
          {inboxCount > 0 && (
            <Link href="/inbox" className="ml-3 text-sm font-normal text-teal-700 hover:underline dark:text-teal-300">
              {inboxCount} in your Inbox to sort
            </Link>
          )}
        </h2>
        {sorted.length > 0 && (
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter"
            aria-label="Filter your resources"
            className="w-56 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
        )}
      </div>
      {problem && <p className="mb-2 text-sm text-rose-600">{problem}</p>}
      {error ? (
        <p className="text-sm text-rose-600">Couldn&apos;t load your resources: {error}</p>
      ) : !data ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : sorted.length === 0 ? (
        <p className="text-sm text-zinc-500">Nothing filed yet.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((u) => (
            <li key={u.id} className="group flex flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
              <ResourcePreview resource={u} onOpen={() => open(u)} />
              <div className="flex-1 space-y-1.5 p-3 text-sm">
                <div className="flex items-start gap-2">
                  <button type="button" onClick={() => open(u)} className="flex-1 text-left font-medium hover:underline">
                    {u.title}
                  </button>
                  {u.containsPii && <PiiBadge />}
                </div>
                <div className="flex flex-wrap gap-1">
                  {u.topics.map((t) => (
                    <span key={t.id} className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                      {t.name}
                    </span>
                  ))}
                </div>
                {u.notes && <p className="text-xs text-zinc-600 dark:text-zinc-400">{u.notes}</p>}
                {u.kind === "link" && <LinkPdfControl resource={u} />}
                <p className="flex flex-wrap items-center gap-3 text-xs text-zinc-500">
                  <span className="flex-1">{resourceMeta(u)}</span>
                  <ResourceShareButton resource={u} />
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => remove(u)}
                    className="invisible text-zinc-400 hover:text-rose-600 group-hover:visible"
                  >
                    Delete
                  </button>
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A camera view for computers with a webcam. Phones use their own camera screen instead. */
function CameraDialog({
  onClose,
  onPhoto,
  onUnavailable,
}: {
  onClose: () => void;
  onPhoto: (file: File) => void;
  onUnavailable: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    let stream: MediaStream | null = null;
    let live = true;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 } }, audio: false })
      .then((s) => {
        if (!live) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play();
        }
      })
      .catch((err: unknown) => {
        if (live) setError(err instanceof Error && err.name === "NotAllowedError" ? "Camera access was blocked." : "No camera found.");
      });
    return () => {
      live = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const capture = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")?.drawImage(v, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
        onPhoto(new File([blob], `photo-${stamp}.jpg`, { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.9,
    );
  };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-label="Take a picture"
      className="m-auto w-[min(48rem,calc(100vw-2rem))] rounded-xl border border-zinc-200 bg-white p-4 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/60 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
    >
      {error ? (
        <div className="space-y-3 text-sm">
          <p>{error}</p>
          <div className="flex gap-2">
            <button type="button" onClick={onUnavailable} className="rounded-md bg-teal-600 px-3 py-1.5 font-medium text-white hover:bg-teal-700">
              Choose a photo instead
            </button>
            <button type="button" onClick={() => dialog.current?.close()} className="rounded-md px-3 py-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <video ref={video} playsInline muted onLoadedData={() => setReady(true)} className="max-h-[70vh] w-full rounded-lg bg-black" />
          <div className="flex justify-center gap-2">
            <button
              type="button"
              disabled={!ready}
              onClick={capture}
              className="rounded-full bg-teal-600 px-5 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
            >
              📷 Capture
            </button>
            <button type="button" onClick={() => dialog.current?.close()} className="rounded-full px-4 py-2 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800">
              Cancel
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

