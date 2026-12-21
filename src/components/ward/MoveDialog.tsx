"use client";

import { useState } from "react";
import { moveToList } from "@/lib/ward/client";
import type { Firm } from "@/lib/ward/firms";
import { patientName, type ListId, type Patient } from "@/lib/ward/types";
import { Modal } from "@/components/Modal";

/** Move a patient to another list: a firm's, or your own. */
export function MoveDialog({ patient, list, firms, onClose }: { patient: Patient; list: ListId; firms: Firm[]; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lists: { id: ListId; name: string; note: string }[] = [
    { id: null, name: "My patients", note: "Only you will see them" },
    ...firms.map((f) => ({ id: f.id, name: f.name, note: "Everyone in the firm will see them" })),
  ];

  async function move(to: ListId) {
    setBusy(true);
    setError(null);
    try {
      await moveToList(list, to, patient);
      onClose();
    } catch (err) {
      setError(`Couldn't move them: ${err instanceof Error ? err.message : String(err)}`);
      setBusy(false);
    }
  }

  return (
    <Modal title={`Move ${patientName(patient)}`} onClose={onClose}>
      <div className="space-y-2">
        {lists
          .filter((l) => l.id !== list)
          .map((l) => (
            <button
              key={l.id ?? "own"}
              type="button"
              disabled={busy}
              onClick={() => void move(l.id)}
              className="block w-full rounded-md border border-zinc-300 px-3 py-2 text-left text-sm hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <span className="font-medium">{l.name}</span>
              <span className="block text-xs text-zinc-500">{l.note}</span>
            </button>
          ))}
        {error && (
          <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
