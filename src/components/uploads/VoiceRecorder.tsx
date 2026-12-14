"use client";

import { useEffect, useRef, useState } from "react";
import { formatDuration, MAX_UPLOAD_BYTES, MAX_VOICE_SECONDS } from "@/lib/uploads/types";
import { VoiceAudio } from "./VoiceAudio";

export type Recording = { blob: Blob; seconds: number; extension: string };

/** Formats to try, best first: Opus in WebM (Chrome, Android, Firefox, Edge), then MP4/AAC (Safari). */
const FORMATS = [
  { mime: "audio/webm;codecs=opus", extension: "webm" },
  { mime: "audio/webm", extension: "webm" },
  { mime: "audio/mp4", extension: "m4a" },
  { mime: "audio/ogg;codecs=opus", extension: "ogg" },
];
/** Speech sounds fine at 64 kbit/s: about 0.5 MB a minute, so 30 minutes stays far under the limit. */
const BITS_PER_SECOND = 64_000;
/** Stop before the file gets near the upload limit, whatever the browser's real bit rate. */
const SIZE_LIMIT = MAX_UPLOAD_BYTES * 0.95;

type State =
  | { step: "idle" }
  | { step: "starting" }
  | { step: "recording" | "paused" }
  | { step: "done"; recording: Recording; url: string; note?: string }
  | { step: "error"; message: string };

function micError(err: unknown): string {
  const name = (err as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Microphone access is blocked. Allow the microphone for this site (tap the icon next to the address, then Permissions or Site settings) and try again.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No microphone was found on this device.";
  if (name === "NotReadableError") return "The microphone is in use by another app. Close it and try again.";
  return `Couldn't start recording: ${err instanceof Error ? err.message : String(err)}`;
}

/**
 * Record a voice note in the browser (MediaRecorder): record, pause, resume, stop, listen back, and
 * record again. Calls onChange with the finished recording (or null when there isn't one), and
 * onBusy while recording, so the form can wait for it.
 */
export function VoiceRecorder({
  onChange,
  onBusy,
}: {
  onChange: (recording: Recording | null) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [state, setState] = useState<State>({ step: "idle" });
  const [elapsed, setElapsed] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const bytes = useRef(0);
  // Time recorded so far: the finished stretches, plus the current one since it started.
  const clock = useRef({ total: 0, since: 0 as number | null });
  const stopNote = useRef<string | undefined>(undefined);
  const callbacks = useRef({ onChange, onBusy });
  useEffect(() => {
    callbacks.current = { onChange, onBusy };
  }, [onChange, onBusy]);

  const seconds = () => {
    const c = clock.current;
    return (c.total + (c.since !== null ? performance.now() - c.since : 0)) / 1000;
  };

  const releaseMic = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };

  const stop = (note?: string) => {
    const r = recorder.current;
    if (!r || r.state === "inactive") return;
    stopNote.current = note;
    r.stop();
  };

  // While recording: tick the timer, and stop at the length or size limit.
  const recording = state.step === "recording";
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      const s = seconds();
      setElapsed(s);
      if (s >= MAX_VOICE_SECONDS) stop(`Stopped at the ${MAX_VOICE_SECONDS / 60}-minute limit.`);
      else if (bytes.current >= SIZE_LIMIT) stop("Stopped: the recording reached the size limit.");
    }, 250);
    return () => clearInterval(timer);
  }, [recording]);

  // Leaving the page or switching to another kind: stop and let go of the microphone.
  useEffect(
    () => () => {
      const r = recorder.current;
      if (r && r.state !== "inactive") {
        r.ondataavailable = null;
        r.onstop = null;
        r.stop();
      }
      releaseMic();
      callbacks.current.onBusy(false);
    },
    [],
  );

  // The playback URL of a finished recording, revoked when it's replaced or the recorder goes.
  const doneUrl = state.step === "done" ? state.url : null;
  useEffect(() => () => void (doneUrl && URL.revokeObjectURL(doneUrl)), [doneUrl]);

  const start = async () => {
    if (typeof window === "undefined" || !window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setState({ step: "error", message: "Recording needs a secure connection (https) and a browser that allows microphone access." });
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      setState({ step: "error", message: "This browser can't record audio. Try Chrome, Edge, Firefox or Safari." });
      return;
    }
    setState({ step: "starting" });
    let mic: MediaStream;
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (err) {
      setState({ step: "error", message: micError(err) });
      return;
    }
    const format = FORMATS.find((f) => MediaRecorder.isTypeSupported(f.mime));
    let r: MediaRecorder;
    try {
      r = new MediaRecorder(mic, { ...(format ? { mimeType: format.mime } : {}), audioBitsPerSecond: BITS_PER_SECOND });
    } catch (err) {
      mic.getTracks().forEach((t) => t.stop());
      setState({ step: "error", message: micError(err) });
      return;
    }
    stream.current = mic;
    recorder.current = r;
    chunks.current = [];
    bytes.current = 0;
    stopNote.current = undefined;
    r.ondataavailable = (e) => {
      if (e.data.size) {
        chunks.current.push(e.data);
        bytes.current += e.data.size;
      }
    };
    r.onstop = () => {
      const c = clock.current;
      if (c.since !== null) c.total += performance.now() - c.since;
      c.since = null;
      releaseMic();
      const type = r.mimeType || format?.mime || "audio/webm";
      const blob = new Blob(chunks.current, { type });
      chunks.current = [];
      const secs = c.total / 1000;
      callbacks.current.onBusy(false);
      if (!blob.size) {
        setState({ step: "error", message: "Nothing was recorded. Check the microphone and try again." });
        callbacks.current.onChange(null);
        return;
      }
      const extension = FORMATS.find((f) => type.startsWith(f.mime.split(";")[0]))?.extension ?? "webm";
      const rec: Recording = { blob, seconds: secs, extension };
      setElapsed(secs);
      setState({ step: "done", recording: rec, url: URL.createObjectURL(blob), note: stopNote.current });
      callbacks.current.onChange(rec);
    };
    clock.current = { total: 0, since: performance.now() };
    setElapsed(0);
    // Hand over the audio every second, so the size limit can be watched while recording.
    r.start(1000);
    setState({ step: "recording" });
    callbacks.current.onBusy(true);
    callbacks.current.onChange(null);
  };

  const pause = () => {
    const r = recorder.current;
    if (r?.state !== "recording") return;
    r.pause();
    const c = clock.current;
    if (c.since !== null) c.total += performance.now() - c.since;
    c.since = null;
    setElapsed(seconds());
    setState({ step: "paused" });
  };

  const resume = () => {
    const r = recorder.current;
    if (r?.state !== "paused") return;
    r.resume();
    clock.current.since = performance.now();
    setState({ step: "recording" });
  };

  const discard = () => {
    if (state.step === "done" && !confirm("Delete this recording and record again?")) return;
    setState({ step: "idle" });
    setElapsed(0);
    onChange(null);
  };

  const button = "rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800";
  const limit = `${MAX_VOICE_SECONDS / 60} min`;

  return (
    <div className="space-y-3">
      {(state.step === "idle" || state.step === "starting" || state.step === "error") && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={start}
            disabled={state.step === "starting"}
            className="flex items-center gap-2 rounded-full bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-60"
          >
            <span className="inline-block h-3 w-3 rounded-full bg-white" aria-hidden />
            {state.step === "starting" ? "Starting…" : state.step === "error" ? "Try again" : "Start recording"}
          </button>
          <span className="text-xs text-zinc-500">Up to {limit}. Your browser asks for the microphone the first time.</span>
        </div>
      )}
      {state.step === "error" && <p className="text-sm text-rose-600">{state.message}</p>}

      {(state.step === "recording" || state.step === "paused") && (
        <div className="flex flex-wrap items-center gap-3 rounded-md bg-rose-50 p-3 dark:bg-rose-950/40">
          <span className="flex items-center gap-2 text-sm font-medium">
            <span
              className={`inline-block h-3 w-3 rounded-full ${state.step === "recording" ? "animate-pulse bg-rose-600" : "bg-zinc-400"}`}
              aria-hidden
            />
            {state.step === "recording" ? "Recording" : "Paused"}
          </span>
          <span className="font-mono text-lg tabular-nums" aria-live="off">
            {formatDuration(elapsed)}
          </span>
          <span className="text-xs text-zinc-500">of {limit}</span>
          <span className="ml-auto flex gap-2">
            {state.step === "recording" ? (
              <button type="button" onClick={pause} className={button}>
                ⏸ Pause
              </button>
            ) : (
              <button type="button" onClick={resume} className={button}>
                ⏺ Resume
              </button>
            )}
            <button type="button" onClick={() => stop()} className="rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900">
              ⏹ Stop
            </button>
          </span>
        </div>
      )}

      {state.step === "done" && (
        <div className="space-y-2 rounded-md bg-zinc-50 p-3 dark:bg-zinc-950">
          <p className="text-sm">
            <span className="font-medium">Recorded {formatDuration(state.recording.seconds)}</span>
            <span className="text-zinc-500"> · {(state.recording.blob.size / 1024 ** 2).toFixed(1)} MB · listen back before saving</span>
          </p>
          {state.note && <p className="text-xs text-amber-700 dark:text-amber-300">{state.note}</p>}
          <VoiceAudio src={state.url} />
          <button type="button" onClick={discard} className="text-sm text-zinc-600 hover:text-rose-600 dark:text-zinc-400">
            ↺ Record again
          </button>
        </div>
      )}
    </div>
  );
}
