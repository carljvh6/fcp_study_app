"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { UploadTask } from "firebase/storage";
import { deleteUpload, openUpload, startUpload, uploadBlob, useUploads } from "@/lib/uploads/client";
import { MAX_UPLOAD_BYTES, type UploadTopic, type UploadedResource } from "@/lib/uploads/types";

const CATEGORY_LABELS: Record<string, string> = {
  presentation: "Presentation",
  must_know: "Must know",
  must_recognise: "Must recognise",
  procedure: "Procedure",
  interpretation: "Interpretation",
  topic: "Topic",
};

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

type Picked = { file: File; source: "file" | "camera" };

/** The Add resource tab: the upload form and the resources you've added. */
export function AddResource({ topics }: { topics: UploadTopic[] }) {
  const [picked, setPicked] = useState<Picked | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [chosen, setChosen] = useState<UploadTopic[]>([]);
  const [pii, setPii] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ sent: number; total: number } | null>(null);
  const task = useRef<UploadTask | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const phoneCamera = useRef<HTMLInputElement>(null);

  // A preview of the picked image.
  useEffect(() => {
    if (!picked || !picked.file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(picked.file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- object URL has to be made and revoked here
    setPreview(url);
    return () => {
      URL.revokeObjectURL(url);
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
    setTitle("");
    setNotes("");
    setChosen([]);
    setPii(false);
    if (fileInput.current) fileInput.current.value = "";
    if (phoneCamera.current) phoneCamera.current.value = "";
  };

  const problem = !picked
    ? "Choose a file or take a photo."
    : chosen.length === 0
      ? "Pick at least one topic."
      : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (problem || !picked) {
      setMessage({ ok: false, text: problem ?? "" });
      return;
    }
    setBusy(true);
    setMessage(null);
    setProgress({ sent: 0, total: picked.file.size });
    const shownTitle = title.trim() || picked.file.name;
    try {
      const upload = startUpload(
        {
          file: picked.file,
          fileName: picked.file.name || (picked.source === "camera" ? "photo.jpg" : "file"),
          title: shownTitle,
          notes,
          containsPii: pii,
          source: picked.source,
          topics: chosen,
        },
        (sent, total) => setProgress({ sent, total }),
      );
      task.current = upload.task;
      await upload.done;
      setMessage({ ok: true, text: `Saved “${shownTitle}”.` });
      reset();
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
  const input =
    "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-zinc-700 dark:bg-zinc-900";

  return (
    <div className="space-y-10">
      <form onSubmit={submit} className="max-w-3xl space-y-5 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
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

        <div>
          <label htmlFor="resource-title" className={label}>
            Title
          </label>
          <input id="resource-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. ECG: anterior STEMI" className={input} />
        </div>

        <div>
          <span className={label}>Topics it falls under</span>
          <TopicPicker topics={topics} chosen={chosen} onChange={setChosen} inputClass={input} />
        </div>

        <div>
          <label htmlFor="resource-notes" className={label}>
            Notes <span className="font-normal text-zinc-500">(optional)</span>
          </label>
          <textarea id="resource-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={input} />
        </div>

        <label className={`flex items-start gap-2 rounded-md border px-3 py-2 ${pii ? "border-rose-300 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40" : "border-zinc-200 dark:border-zinc-800"}`}>
          <input type="checkbox" checked={pii} onChange={(e) => setPii(e.target.checked)} className="mt-1 accent-rose-600" />
          <span>
            <span className={`text-sm font-medium ${pii ? "text-rose-700 dark:text-rose-300" : ""}`}>Contains PII</span>
            <span className="block text-xs text-zinc-500">
              Tick if it has personally identifiable information: a patient&apos;s name, ID or folder number, date of birth,
              face, address… It&apos;s saved with the resource so it can be handled carefully.
            </span>
          </span>
        </label>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save resource"}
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
          {message && <p className={`text-sm ${message.ok ? "text-teal-700 dark:text-teal-300" : "text-rose-600"}`}>{message.text}</p>}
        </div>
      </form>

      <UploadList />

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

/** Type to search the 592 syllabus topics; pick one or more. */
function TopicPicker({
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
          aria-controls="topic-picker-list"
          aria-expanded={open && matches.length > 0}
          className={inputClass}
        />
        {open && matches.length > 0 && (
          <ul id="topic-picker-list" role="listbox" className="absolute z-10 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-zinc-200 bg-white py-1 text-sm shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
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

function UploadList() {
  const { data, error } = useUploads();
  const uploads = data ?? [];
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const shown = uploads.filter(
    (u) => !q || [u.title, u.notes, u.fileName, ...u.topics.map((t) => t.name)].join(" ").toLowerCase().includes(q),
  );

  const remove = (u: UploadedResource) => {
    if (!confirm(`Delete “${u.title}”? The file is deleted too.`)) return;
    startTransition(async () => {
      await deleteUpload(u).catch((err: unknown) => setProblem(`Couldn't delete it: ${err instanceof Error ? err.message : String(err)}`));
    });
  };

  const open = (u: UploadedResource) => {
    setProblem(null);
    openUpload(u).catch((err: unknown) => setProblem(`Couldn't open it: ${err instanceof Error ? err.message : String(err)}`));
  };

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="flex-1 text-lg font-semibold">
          Your resources <span className="text-sm font-normal text-zinc-500">({uploads.length})</span>
        </h2>
        {uploads.length > 0 && (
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
      ) : uploads.length === 0 ? (
        <p className="text-sm text-zinc-500">Nothing added yet.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((u) => (
            <li key={u.id} className="group flex flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
              <button type="button" onClick={() => open(u)} className="block bg-zinc-100 dark:bg-zinc-950">
                {u.contentType.startsWith("image/") && u.contentType !== "image/heic" ? (
                  <Thumbnail upload={u} />
                ) : (
                  <div className="flex h-40 items-center justify-center text-3xl text-zinc-400">
                    {u.contentType === "application/pdf" ? "PDF" : "📄"}
                  </div>
                )}
              </button>
              <div className="flex-1 space-y-1.5 p-3 text-sm">
                <div className="flex items-start gap-2">
                  <button type="button" onClick={() => open(u)} className="flex-1 text-left font-medium hover:underline">
                    {u.title}
                  </button>
                  {u.containsPii && (
                    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-950 dark:text-rose-300" title="Contains personally identifiable information">
                      PII
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {u.topics.map((t) => (
                    <span key={t.id} className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                      {t.name}
                    </span>
                  ))}
                </div>
                {u.notes && <p className="text-xs text-zinc-600 dark:text-zinc-400">{u.notes}</p>}
                <p className="flex items-center text-xs text-zinc-500">
                  <span className="flex-1">
                    {new Date(u.createdAt).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" })} ·{" "}
                    {formatSize(u.size)} · {u.source === "camera" ? "photo" : u.fileName}
                  </span>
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

/** An image upload's picture, read through the Storage SDK with your sign-in (no public link). */
function Thumbnail({ upload }: { upload: UploadedResource }) {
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
