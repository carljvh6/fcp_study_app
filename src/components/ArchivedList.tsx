import type { Deleted } from "@/lib/ward/firms";
import { formatMoment } from "@/lib/due";
import { RestoreButton } from "./DeletedItems";

/** Firms or groups that are put away. onRestore: only for whoever can. */
export function ArchivedList({ what, rows, whoRestores, busy }: { what: string; rows: { id: string; name: string; archived: Deleted; onRestore?: () => void }[]; whoRestores: string; busy: boolean }) {
  return (
    <section aria-label={`Archived ${what}`}>
      <h3 className="font-semibold">Archived {what}</h3>
      <ul className="mt-1 divide-y divide-zinc-200 dark:divide-zinc-800">
        {rows.map((r) => (
          <li key={r.id} className="flex items-start gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="break-words">{r.name}</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Archived {formatMoment(r.archived.at)}
                {r.archived.by && ` by ${r.archived.by}`}
                {!r.onRestore && `. ${whoRestores}.`}
              </p>
            </div>
            {r.onRestore && <RestoreButton what={r.name} disabled={busy} onClick={r.onRestore} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
