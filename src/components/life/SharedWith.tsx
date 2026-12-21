"use client";

import { useState, type FormEvent } from "react";
import { DATE_INPUT_CLASS } from "@/components/DueDate";
import type { LifeItem } from "@/lib/life/items";
import { addPerson, isMine, MAX_PEOPLE, moveItem, myEmail, removePerson, type SharedList } from "@/lib/life/shared";

export const button =
  "rounded-md border border-zinc-300 px-2.5 py-1 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";
// text-base on phones: iOS zooms the page into any smaller input.
export const textInput =
  "min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-base outline-none focus:border-teal-500 sm:text-sm dark:border-zinc-700 dark:bg-zinc-900";

/** Runs a change that waits for the server, with whether it's busy and what went wrong. */
export function useRun() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      const denied = (err as { code?: string }).code === "permission-denied";
      setError(denied ? "The server refused this. The latest database rules may still have to be deployed." : err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

export const ErrorText = ({ error }: { error: string | null }) =>
  error && (
    <p role="alert" className="mt-2 text-sm text-rose-600 dark:text-rose-400">
      {error}
    </p>
  );

/** On the card of an item at the top: whether it's only yours or a group's, to change. */
export function WhoSees({ item, groups, all }: { item: LifeItem; groups: SharedList[]; all: LifeItem[] }) {
  const { busy, error, run } = useRun();
  const { shared } = item;
  // Shared by itself, by someone else: it isn't yours to move.
  if (shared && !shared.name && !isMine(shared)) return null;
  const move = (to: string) => {
    if (to === shared?.id) return;
    if (shared && shared.emails.length > 1 && !confirm(`Move ${item.text}? The others in ${shared.name ?? "this list"} will no longer see it${to ? ", unless they're in the other group" : ""}.`)) return;
    void run(() => moveItem(item, to || null, all));
  };
  return (
    <div className="mt-5 border-t border-zinc-200 pt-3 text-sm dark:border-zinc-800">
      <label className="flex flex-wrap items-center gap-2 font-semibold">
        Who sees this
        <select value={shared?.id ?? ""} disabled={busy} onChange={(e) => move(e.target.value)} className={`max-w-full font-normal ${DATE_INPUT_CLASS}`}>
          <option value="">Just me</option>
          {shared && !shared.name && <option value={shared.id}>The people below</option>}
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
      {groups.length === 0 && !shared && <p className="mt-1 text-zinc-500">To share it, make a group first with 👥 Groups at the top of the page.</p>}
      <ErrorText error={error} />
    </div>
  );
}

/** Who's in a group: its owner adds and removes people, the others can leave. `what`: what it's called. */
export function People({ list, what }: { list: SharedList; what: string }) {
  const [email, setEmail] = useState("");
  const { busy, error, setError, run } = useRun();
  const me = myEmail();
  const mine = isMine(list);
  const others = list.emails.filter((e) => e !== me);

  const add = (e: FormEvent) => {
    e.preventDefault();
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return setError("Type their full email address.");
    if (clean === me) return setError("That's your own address.");
    if (others.includes(clean)) return setError("They're already in it.");
    if (list.emails.length >= MAX_PEOPLE) return setError(`At most ${MAX_PEOPLE} people can be in it.`);
    void run(async () => {
      await addPerson(list, clean);
      setEmail("");
    });
  };

  return (
    <div className="mt-2 text-sm">
      {!mine && <p>Made by {list.ownerName}.</p>}
      {others.length > 0 ? (
        <ul>
          {others.map((e) => (
            <li key={e} className="flex items-center gap-2 py-1">
              <span className="min-w-0 flex-1 break-all">{e}</span>
              {mine && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (confirm(`Remove ${e} from ${what}? They'll no longer see it.`)) void run(() => removePerson(list, e));
                  }}
                  aria-label={`Remove ${e}`}
                  className={button}
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-zinc-500">Nobody else yet.</p>
      )}
      {mine ? (
        <form onSubmit={add} noValidate autoComplete="off" className="mt-1 flex gap-2">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label={`Email address of the person to add to ${what}`}
            placeholder="Their Google email address"
            className={textInput}
          />
          <button type="submit" disabled={busy || !email.trim()} className={`shrink-0 ${button}`}>
            Add person
          </button>
        </form>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (me && confirm(`Leave ${what}? You'll no longer see it.`)) void run(() => removePerson(list, me));
          }}
          className={`mt-1 ${button}`}
        >
          Leave
        </button>
      )}
      <ErrorText error={error} />
    </div>
  );
}
