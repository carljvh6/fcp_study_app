"use client";

import { useState, type FormEvent } from "react";
import type { LifeItem } from "@/lib/life/items";
import { addPerson, isMine, MAX_PEOPLE, myEmail, removePerson } from "@/lib/life/shared";

const button =
  "rounded-md border border-zinc-300 px-2.5 py-1 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";

/** On the card of an item at the top: who else sees it and its list. */
export function SharedWith({ item, all }: { item: LifeItem; all: LifeItem[] }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { shared } = item;
  const me = myEmail();
  const mine = !shared || isMine(shared);
  const others = shared?.emails.filter((e) => e !== me) ?? [];

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      const denied = (err as { code?: string }).code === "permission-denied";
      setError(denied ? "The server refused this. Sharing may not be switched on yet (the database rules need to be deployed)." : err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const add = (e: FormEvent) => {
    e.preventDefault();
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return setError("Type their full email address.");
    if (clean === me) return setError("That's your own address.");
    if (others.includes(clean)) return setError("They're already in this list.");
    if (others.length + 2 > MAX_PEOPLE) return setError(`A list can have at most ${MAX_PEOPLE} people.`);
    void run(async () => {
      await addPerson(item, clean, all);
      setEmail("");
    });
  };

  return (
    <section aria-label="Shared with" className="mt-5 border-t border-zinc-200 pt-3 text-sm dark:border-zinc-800">
      <h3 className="font-semibold">Shared with</h3>
      {!mine && <p className="mt-1">Shared by {shared.ownerName}. Everyone here can change it.</p>}
      {others.length > 0 ? (
        <ul className="mt-1">
          {others.map((e) => (
            <li key={e} className="flex items-center gap-2 py-1">
              <span className="min-w-0 flex-1 break-all">{e}</span>
              {mine && shared && (
                <button type="button" disabled={busy} onClick={() => void run(() => removePerson(shared, e))} aria-label={`Remove ${e}`} className={button}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-zinc-500">Nobody else. Only you see this.</p>
      )}
      {mine ? (
        <form onSubmit={add} noValidate autoComplete="off" className="mt-2">
          <div className="flex gap-2">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-label="Email address of the person to add"
              placeholder="Their Google email address"
              // text-base on phones: iOS zooms the page into any smaller input.
              className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-base outline-none focus:border-teal-500 sm:text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <button type="submit" disabled={busy || !email.trim()} className={`shrink-0 ${button}`}>
              {busy ? "Saving…" : "Add person"}
            </button>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            They&apos;ll see and can change this item and its list, nothing else of yours. They need access to Life Admin in this app.
          </p>
        </form>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (me && confirm(`Leave ${item.text}? You'll no longer see it.`)) void run(() => removePerson(shared, me));
          }}
          className={`mt-2 ${button}`}
        >
          Leave this list
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
    </section>
  );
}
