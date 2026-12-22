"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { inputClass } from "@/components/uploads/shared";
import { addPatient, updatePatient } from "@/lib/ward/client";
import { shrinkPicture } from "@/lib/picture";
import { rememberWard } from "@/lib/ward/wards";
import { matchWard, type ListId, type Patient } from "@/lib/ward/types";
import { today } from "@/lib/due";
import { Modal } from "@/components/Modal";
import { StickerImage } from "./StickerImage";
import { WardPicker } from "./WardPicker";

const secondaryButton =
  "rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";

/** Add a patient, or edit one (then `patient` is set). */
export function PatientForm({
  list,
  patient,
  wards,
  onClose,
  onAdded,
}: {
  /** The list the patient is on, or is added to. */
  list: ListId;
  patient?: Patient;
  /** Wards used before, most common first. */
  wards: string[];
  onClose: () => void;
  onAdded?: (id: string) => void;
}) {
  const [firstName, setFirstName] = useState(patient?.firstName ?? "");
  const [surname, setSurname] = useState(patient?.surname ?? "");
  const [folderNumber, setFolderNumber] = useState(patient?.folderNumber ?? "");
  const [birthDate, setBirthDate] = useState(patient?.birthDate ?? "");
  const [ward, setWard] = useState(patient?.ward ?? "");
  // A new picture, null once removed, undefined while unchanged.
  const [sticker, setSticker] = useState<{ blob: Blob; url: string } | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  const stickerUrl = sticker?.url;
  useEffect(() => () => void (stickerUrl && URL.revokeObjectURL(stickerUrl)), [stickerUrl]);

  const hasOldSticker = sticker === undefined && !!patient?.stickerAt;
  const hasSticker = !!sticker || hasOldSticker;

  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await shrinkPicture(file);
      setSticker({ blob, url: URL.createObjectURL(blob) });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ward.trim()) return setError("Add the ward the patient is in.");
    if (!surname.trim() && !firstName.trim() && !hasSticker) return setError("Add a name or a picture of the sticker.");
    setBusy(true);
    setError(null);
    const details = { firstName, surname, folderNumber, birthDate, ward: matchWard(ward, wards) };
    try {
      if (patient) await updatePatient(list, patient.id, details, sticker === undefined ? undefined : (sticker?.blob ?? null));
      else onAdded?.(await addPatient(list, details, sticker?.blob ?? null));
      if (details.ward !== patient?.ward) rememberWard(details.ward);
      onClose();
    } catch (err) {
      setError(`Couldn't save: ${err instanceof Error ? err.message : String(err)}`);
      setBusy(false);
    }
  }

  return (
    <Modal title={patient ? "Edit patient" : "Add patient"} onClose={onClose}>
      <form onSubmit={submit} autoComplete="off" className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium">
            Name
            <input value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={100} className={`mt-1 ${inputClass}`} />
          </label>
          <label className="text-sm font-medium">
            Surname
            <input value={surname} onChange={(e) => setSurname(e.target.value)} maxLength={100} className={`mt-1 ${inputClass}`} />
          </label>
          <label className="text-sm font-medium">
            Folder number
            <input value={folderNumber} onChange={(e) => setFolderNumber(e.target.value)} maxLength={50} className={`mt-1 ${inputClass}`} />
          </label>
          <label className="text-sm font-medium">
            Birthdate (optional)
            {/* With these limits the browser stops a year typed as 61. */}
            <input type="date" value={birthDate} min="1900-01-01" max={today()} onChange={(e) => setBirthDate(e.target.value)} className={`mt-1 dark:[color-scheme:dark] ${inputClass}`} />
          </label>
          <WardPicker value={ward} wards={wards} onChange={setWard} />
        </div>

        <div>
          <p className="text-sm font-medium">Picture of sticker</p>
          {sticker ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local blob
            <img src={sticker.url} alt="The new sticker picture" className="mt-2 max-h-48 rounded-md" />
          ) : (
            hasOldSticker && <StickerImage list={list} patientId={patient!.id} className="mt-2 max-h-48 rounded-md" />
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void pick(e.target)} />
            <input ref={picker} type="file" accept="image/*" className="hidden" onChange={(e) => void pick(e.target)} />
            {/* capture only works on phones and tablets; on a computer it's the same as choosing a file. */}
            <button type="button" disabled={busy} onClick={() => camera.current?.click()} className={`${secondaryButton} hidden pointer-coarse:block`}>
              📷 Take photo
            </button>
            <button type="button" disabled={busy} onClick={() => picker.current?.click()} className={secondaryButton}>
              {hasSticker ? "Replace picture" : "Choose picture"}
            </button>
            {hasSticker && (
              <button type="button" disabled={busy} onClick={() => setSticker(null)} className={secondaryButton}>
                Remove picture
              </button>
            )}
          </div>
        </div>

        {error && (
          <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-teal-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {patient ? "Save" : "Add patient"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
