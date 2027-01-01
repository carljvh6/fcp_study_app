"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Modal } from "@/components/Modal";
import { inputClass } from "@/components/uploads/shared";
import { today } from "@/lib/due";
import { addPatients } from "@/lib/ward/client";
import { openPhoto, readWords } from "@/lib/ward/scan/client";
import { FIELDS, readPatients, type Field, type Kind, type ScannedPatient } from "@/lib/ward/scan/readPatients";
import { LEFT_KINDS, matchWard, type ListId, type Patient } from "@/lib/ward/types";
import { rememberWard } from "@/lib/ward/wards";
import { WardPicker } from "./WardPicker";

const secondaryButton =
  "rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";

const KINDS: { kind: Kind; label: string; hint: string }[] = [
  { kind: "list", label: "A list on a screen", hint: "Get the whole table in the photo, with its headings. Hold the phone straight in front of the screen, as close as fits." },
  { kind: "stickers", label: "Patient stickers", hint: "Lay them flat, the right way up, with a little space between them." },
];

const LABELS: Record<Field, string> = { surname: "Surname", firstName: "Name", folderNumber: "Folder number", birthDate: "Birthdate", ward: "Ward" };

/** A patient to check; `id` is only for this dialog. */
type Row = ScannedPatient & { id: number; add: boolean };

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\d]/gu, "");
/** "F7" on a list is the ward "Ward F7" here. */
const knownWard = (read: string, wards: string[]) => {
  const short = (w: string) => plain(w.replace(/^ward\b/i, ""));
  return wards.find((w) => short(w) !== "" && short(w) === short(read)) ?? matchWard(read, wards);
};

/** Takes patients from a photo of a list or of stickers. It's read on this device, and not saved. Nothing is added before you've checked it. */
export function ScanDialog({ list, patients, wards, onClose, onAdded }: {
  list: ListId;
  /** Who's already on the list. */
  patients: Patient[];
  /** Wards used before, most common first. */
  wards: string[];
  onClose: () => void;
  onAdded: () => void;
}) {
  const [kind, setKind] = useState<Kind>("list");
  const [photo, setPhoto] = useState<ImageBitmap | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [wardForRest, setWardForRest] = useState("");
  const [error, setError] = useState<string | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const reading = useRef<AbortController | null>(null);
  const kindName = useId();

  useEffect(() => () => reading.current?.abort(), []);
  useEffect(() => () => photo?.close(), [photo]);

  /** Who on the list has this folder number. */
  const already = (folderNumber: string) => (plain(folderNumber) ? patients.find((p) => plain(p.folderNumber) === plain(folderNumber)) : undefined);

  async function read(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    reading.current?.abort();
    const abort = new AbortController();
    reading.current = abort;
    setError(null);
    setRows(null);
    setPhoto(null);
    setProgress("Opening the photo…");
    try {
      const opened = await openPhoto(file);
      if (abort.signal.aborted) return opened.close();
      setPhoto(opened);
      const words = await readWords(opened, (done, of) => setProgress(of ? `Reading the text: ${Math.round((done / of) * 100)}%` : "Looking for text…"), abort.signal);
      const found = readPatients(words, kind);
      if (found.length === 0) {
        setError(
          kind === "list"
            ? "No patients found. The headings (such as Surname and Folder number) have to be in the photo. If these are stickers, choose Patient stickers."
            : "No stickers found. Try again closer, or choose A list on a screen if it's a table.",
        );
      } else {
        setRows(found.map((p, id) => ({ ...p, ward: p.ward && knownWard(p.ward, wards), id, add: !already(p.folderNumber) })));
      }
    } catch (err) {
      if (!abort.signal.aborted) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (reading.current === abort) setProgress(null);
    }
  }

  const change = (id: number, field: Field, value: string) =>
    setRows((now) => now?.map((r) => (r.id === id ? { ...r, [field]: value, doubts: { ...r.doubts, [field]: undefined } } : r)) ?? null);

  const wardOf = (row: Row) => row.ward.trim() || wardForRest.trim();
  const chosen = rows?.filter((r) => r.add) ?? [];
  const noWard = rows?.some((r) => r.add && !r.ward.trim()) ?? false;
  const toCheck = chosen.reduce((n, r) => n + FIELDS.filter((f) => r.doubts[f] && !(f === "ward" && !r.ward.trim() && wardForRest.trim())).length, 0);

  function add() {
    const nameless = chosen.find((r) => !r.surname.trim() && !r.firstName.trim());
    if (nameless) return setError(`Add a name for patient ${rows!.indexOf(nameless) + 1}, or untick them.`);
    if (chosen.some((r) => !wardOf(r))) return setError("Choose the ward for the patients without one.");
    addPatients(list, chosen.map((r) => ({ firstName: r.firstName, surname: r.surname, folderNumber: r.folderNumber, birthDate: r.birthDate, ward: matchWard(wardOf(r), wards) })));
    for (const ward of new Set(chosen.map((r) => matchWard(wardOf(r), wards)))) rememberWard(ward);
    onAdded();
  }

  return (
    <Modal title="Scan a patient list" onClose={onClose}>
      <div className="space-y-4">
        <input ref={camera} type="file" accept="image/*" capture="environment" aria-label="Take photo" className="hidden" onChange={(e) => void read(e.target)} />
        <input ref={picker} type="file" accept="image/*" aria-label="Choose picture" className="hidden" onChange={(e) => void read(e.target)} />

        {!rows && (
          <>
            <fieldset disabled={!!progress} className="space-y-1">
              <legend className="text-sm font-medium">What&apos;s in the photo?</legend>
              {KINDS.map((k) => (
                <label key={k.kind} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
                  <input type="radio" name={kindName} checked={kind === k.kind} onChange={() => setKind(k.kind)} className="h-4 w-4 accent-teal-600" />
                  {k.label}
                </label>
              ))}
            </fieldset>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">{KINDS.find((k) => k.kind === kind)!.hint}</p>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">The photo is read on this device. It isn&apos;t sent anywhere or saved in the app, and you check everything before it&apos;s added.</p>
          </>
        )}

        {photo && <Part photo={photo} area={null} label="The photo" className="max-h-64 w-full rounded-md object-contain" />}

        {progress ? (
          <p role="status" className="text-sm font-medium">
            {progress}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {/* capture only works on phones and tablets; on a computer it's the same as choosing a file. */}
            <button type="button" onClick={() => camera.current?.click()} className={`${secondaryButton} hidden pointer-coarse:block`}>
              📷 {photo ? "Take another photo" : "Take photo"}
            </button>
            <button type="button" onClick={() => picker.current?.click()} className={secondaryButton}>
              {photo ? "Choose another picture" : "Choose picture"}
            </button>
          </div>
        )}

        {rows && photo && (
          <>
            <p className="text-sm">
              Found <strong>{rows.length}</strong> {rows.length === 1 ? "patient" : "patients"}. Compare each with its piece of the photo, and count that nobody is missing.
            </p>
            {noWard && <WardForRest value={wardForRest} wards={wards} onChange={setWardForRest} />}
            <ul className="space-y-3">
              {rows.map((row, i) => (
                <PatientToCheck
                  key={row.id}
                  number={i + 1}
                  row={row}
                  photo={photo}
                  here={already(row.folderNumber)}
                  onTick={(on) => setRows(rows.map((r) => (r.id === row.id ? { ...r, add: on } : r)))}
                  onChange={(field, value) => change(row.id, field, value)}
                />
              ))}
            </ul>
          </>
        )}

        {error && (
          <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {toCheck > 0 && <p className="mr-auto text-sm text-amber-700 dark:text-amber-400">⚠️ {toCheck} {toCheck === 1 ? "detail" : "details"} to check</p>}
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          {rows && (
            <button type="button" disabled={chosen.length === 0} onClick={add} className="rounded-md bg-teal-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50">
              Add {chosen.length} {chosen.length === 1 ? "patient" : "patients"}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

function WardForRest({ value, wards, onChange }: { value: string; wards: string[]; onChange: (ward: string) => void }) {
  return (
    <div className="rounded-md border border-amber-400 p-3">
      <p className="mb-2 text-sm">Some patients have no ward in the photo. Choose one for them:</p>
      <WardPicker value={value} wards={wards} onChange={onChange} />
    </div>
  );
}

function PatientToCheck({ number, row, photo, here, onTick, onChange }: {
  number: number;
  row: Row;
  photo: ImageBitmap;
  /** The patient on the list with this folder number. */
  here: Patient | undefined;
  onTick: (add: boolean) => void;
  onChange: (field: Field, value: string) => void;
}) {
  return (
    <li className={`rounded-lg border border-zinc-200 p-3 dark:border-zinc-700 ${row.add ? "" : "opacity-60"}`}>
      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={row.add} onChange={(e) => onTick(e.target.checked)} className="h-4 w-4 accent-teal-600" />
        Add patient {number}
      </label>
      {here && (
        <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
          Already on this list: {here.left ? LEFT_KINDS.find((k) => k.how === here.left?.how)?.label.toLowerCase() : here.ward}
        </p>
      )}
      <div className="mt-2 overflow-x-auto rounded-md bg-zinc-100 dark:bg-zinc-800">
        <Part photo={photo} area={row.area} label={`Patient ${number} in the photo`} className="h-auto max-h-40 max-w-none" />
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {FIELDS.map((field) => {
          const doubt = row.doubts[field];
          return (
            <label key={field} className="text-xs font-medium">
              {LABELS[field]}
              <input
                type={field === "birthDate" ? "date" : "text"}
                value={row[field]}
                {...(field === "birthDate" ? { min: "1900-01-01", max: today() } : { maxLength: field === "folderNumber" ? 50 : 100 })}
                onChange={(e) => onChange(field, e.target.value)}
                autoComplete="off"
                className={`mt-0.5 dark:[color-scheme:dark] ${inputClass} ${doubt ? "border-amber-500! ring-2 ring-amber-500/30" : ""}`}
              />
              {doubt && <span className="text-amber-700 dark:text-amber-400">⚠️ {doubt}</span>}
            </label>
          );
        })}
      </div>
    </li>
  );
}

/** How tall a line of a list is shown, in pixels: readable, and then scrolled sideways on a phone. */
const LINE_HEIGHT = 26;

/** A patient's piece of the photo, turned straight, with a little around it, or all of the photo if there's no area. */
function Part({ photo, area, label, className }: { photo: ImageBitmap; area: ScannedPatient["area"] | null; label: string; className: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const context = el?.getContext("2d");
    if (!el || !context) return;
    const { left, top, right, bottom, slope } = area ?? { left: 0, top: 0, right: photo.width, bottom: photo.height, slope: 0 };
    // Without the height that only comes from the line going up or down.
    const inside = Math.max(1, bottom - top - Math.abs(slope) * (right - left));
    const margin = area ? inside * 0.2 + 4 : 0;
    const width = right - left + 2 * margin;
    const height = inside + 2 * margin;
    // A line of a list is wide and low; a sticker, or the whole photo, isn't.
    const shown = !area ? Math.min(1, 1200 / width) : width > height * 5 ? LINE_HEIGHT / height : Math.min(1, 300 / width);
    // Twice as many pixels, for sharp screens.
    el.width = Math.round(width * shown * 2);
    el.height = Math.round(height * shown * 2);
    if (area) el.style.width = `${Math.round(width * shown)}px`;
    context.imageSmoothingQuality = "high";
    context.translate(el.width / 2, el.height / 2);
    context.scale(shown * 2, shown * 2);
    context.rotate(-Math.atan(slope));
    context.drawImage(photo, -(left + right) / 2, -(top + bottom) / 2);
  }, [photo, area]);
  return <canvas ref={canvas} role="img" aria-label={label} className={className} />;
}
