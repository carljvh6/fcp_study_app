"use client";

import { useState } from "react";
import { Modal } from "@/components/Modal";
import { formatMoment } from "@/lib/due";
import type { Deleted } from "@/lib/ward/firms";

export type DeletedRow = { id: string; text: string; detail: string; deleted: Deleted; onRestore: () => void };

/** How many it shows at first: nothing is ever deleted for good, so they add up. */
const SHOWN = 50;

export const RestoreButton = ({ what, disabled, onClick }: { what: string; disabled?: boolean; onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-label={`Restore ${what}`}
    className="shrink-0 rounded-md border border-zinc-300 px-2 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
  >
    Restore
  </button>
);

export const describeDeleted = ({ at, by }: Deleted) => `Deleted ${formatMoment(at)}${by ? ` by ${by}` : ""}`;

/** What was deleted from a list, latest first, to restore. */
export function DeletedItems({ rows, onClose }: { rows: DeletedRow[]; onClose: () => void }) {
  const [all, setAll] = useState(false);
  const sorted = [...rows].sort((a, b) => b.deleted.at.localeCompare(a.deleted.at));
  const shown = all ? sorted : sorted.slice(0, SHOWN);
  return (
    <Modal title="Deleted items" onClose={onClose}>
      {rows.length === 0 && <p className="text-sm text-zinc-500 dark:text-zinc-400">Nothing here. What you delete can be restored from this list.</p>}
      <ul className="divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
        {shown.map((r) => (
          <li key={r.id} className="flex items-start gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="font-medium break-words">{r.text}</p>
              {r.detail && <p className="text-xs break-words text-zinc-600 dark:text-zinc-400">{r.detail}</p>}
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{describeDeleted(r.deleted)}</p>
            </div>
            <RestoreButton what={r.text} onClick={r.onRestore} />
          </li>
        ))}
      </ul>
      {shown.length < sorted.length && (
        <button type="button" onClick={() => setAll(true)} className="mt-3 text-sm font-medium text-teal-700 hover:underline dark:text-teal-300">
          Show {sorted.length - shown.length} more
        </button>
      )}
    </Modal>
  );
}
