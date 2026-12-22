"use client";

import { useState, type FormEvent } from "react";
import { Modal } from "@/components/Modal";
import type { LifeItem } from "@/lib/life/items";
import { createGroup, deleteGroup, isMine, MAX_GROUP_NAME, type SharedList } from "@/lib/life/shared";
import { button, ErrorText, People, textInput, useRun } from "./SharedWith";

/** Make Life Admin groups, and choose who's in them. */
export function GroupsDialog({
  groups,
  items,
  all,
  onShow,
  onClose,
}: {
  groups: SharedList[];
  /** Every item at the top. */
  items: LifeItem[];
  /** With the deleted ones. */
  all: LifeItem[];
  /** Show a group's lists. */
  onShow: (id: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const { busy, error, setError, run } = useRun();

  const create = (e: FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    if (groups.some((g) => g.name?.toLowerCase() === clean.toLowerCase())) return setError("You already have a group with that name.");
    void run(async () => {
      await createGroup(clean);
      setName("");
    });
  };

  return (
    <Modal title="Groups" onClose={onClose}>
      <div className="space-y-4 text-sm">
        <p className="text-zinc-600 dark:text-zinc-400">
          Everyone in a group sees and can change every list in it. Your other lists stay yours alone. People need access to Life Admin in this app.
        </p>
        {groups.map((g) => {
          const inGroup = items.filter((i) => i.shared?.id === g.id);
          return (
            <section key={g.id} aria-label={g.name} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
              <div className="flex items-center justify-between gap-2">
                <h3 className="min-w-0 font-semibold break-words">{g.name}</h3>
                <button type="button" onClick={() => onShow(g.id)} className={`shrink-0 ${button}`}>
                  Show lists
                </button>
              </div>
              <People list={g} what={g.name ?? ""} />
              {isMine(g) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const lists = inGroup.length > 0 ? ` and the ${inGroup.length === 1 ? "item" : `${inGroup.length} items`} in it, for everyone` : "";
                    // Deleted items too: without the group, nobody could restore them.
                    if (confirm(`Delete ${g.name}${lists}? This can't be undone.`)) void run(() => deleteGroup(g, all.filter((i) => i.shared?.id === g.id)));
                  }}
                  className="mt-3 text-xs text-zinc-500 hover:text-rose-600 hover:underline dark:text-zinc-400 dark:hover:text-rose-400"
                >
                  Delete group
                </button>
              )}
            </section>
          );
        })}
        <form onSubmit={create} autoComplete="off">
          <label htmlFor="new-group" className="font-semibold">
            Make a group
          </label>
          <div className="mt-1 flex gap-2">
            <input id="new-group" value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_GROUP_NAME} placeholder="e.g. Home" className={textInput} />
            <button type="submit" disabled={busy || !name.trim()} className="shrink-0 rounded-md bg-teal-600 px-3 py-1.5 font-medium text-white hover:bg-teal-700 disabled:opacity-50">
              Make group
            </button>
          </div>
          <ErrorText error={error} />
        </form>
      </div>
    </Modal>
  );
}
