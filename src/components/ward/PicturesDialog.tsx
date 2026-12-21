"use client";

import { useRef, useState } from "react";
import { Modal } from "@/components/Modal";
import { StoredPicture } from "@/components/StoredPicture";
import { dayOf, formatDay } from "@/lib/due";
import { shrinkPicture } from "@/lib/picture";
import { addPatientPicture, deletePatientPicture } from "@/lib/ward/client";
import { patientPicturePath } from "@/lib/ward/sticker";
import { patientName, type ListId, type Patient } from "@/lib/ward/types";

/** A patient's pictures, apart from their sticker: look at them, add some, delete one. */
export function PicturesDialog({ list, patient, onClose }: { list: ListId; patient: Patient; onClose: () => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async (files: File[]) => {
    setBusy(true);
    setError(null);
    try {
      for (const file of files) await addPatientPicture(list, patient.id, await shrinkPicture(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`Pictures of ${patientName(patient)}`} onClose={onClose}>
      <div className="space-y-4 text-sm">
        {/* Phones offer the camera or the photo library for this. */}
        <input
          ref={picker}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            void add(files);
          }}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => picker.current?.click()}
          className="rounded-md bg-teal-600 px-3 py-1.5 font-medium text-white hover:bg-teal-700 disabled:opacity-50"
        >
          {busy ? "Adding…" : "📷 Add pictures"}
        </button>
        {error && (
          <p role="alert" className="text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}
        {patient.pictures.length === 0 && <p className="text-zinc-500">No pictures yet.</p>}
        {patient.pictures.map((picture) => (
          <figure key={picture.id}>
            <StoredPicture path={patientPicturePath(list, patient.id, picture.id)} alt="Patient picture" className="w-full rounded-md" />
            <figcaption className="mt-1 flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              {[formatDay(dayOf(picture.addedAt)), picture.addedBy].filter(Boolean).join(" · ")}
              <button
                type="button"
                onClick={() => {
                  if (confirm("Delete this picture for good?")) deletePatientPicture(list, patient.id, picture.id);
                }}
                className="rounded px-1.5 py-1 hover:bg-zinc-100 hover:text-rose-600 dark:hover:bg-zinc-800"
              >
                Delete picture
              </button>
            </figcaption>
          </figure>
        ))}
      </div>
    </Modal>
  );
}
