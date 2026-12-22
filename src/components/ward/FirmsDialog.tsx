"use client";

import { useState, type FormEvent } from "react";
import { useAuth, useIsOwner } from "@/components/auth/AuthGate";
import { inputClass } from "@/components/uploads/shared";
import {
  acceptMember,
  addMember,
  askToJoin,
  createFirm,
  leaveFirm,
  MAX_FIRM_NAME,
  removeMember,
  setFirmArchived,
  setMemberLevel,
  setMemberRole,
  useFirmMembers,
  type Firm,
  type FirmMember,
} from "@/lib/ward/firms";
import { useAccessRequests } from "@/lib/access/client";
import { DATE_INPUT_CLASS } from "@/components/DueDate";
import { ArchivedList } from "@/components/ArchivedList";
import { Modal } from "@/components/Modal";
import { LEVELS, type Level } from "@/lib/ward/types";
import { FirmBackup } from "./FirmBackup";

const button =
  "rounded-md border border-zinc-300 px-2.5 py-1 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";
const primary = "rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50";

type Run = (fn: () => Promise<unknown>) => Promise<void>;

/** Join, create and manage firms. `firms` is null while loading. */
export function FirmsDialog({
  firms,
  loadError,
  onOpen,
  onClose,
}: {
  firms: Firm[] | null;
  loadError: string | null;
  /** Show a firm's patients. */
  onOpen: (firmId: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run: Run = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const create = (e: FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    if (firms?.some((f) => !f.archived && f.name.toLowerCase() === clean.toLowerCase())) return setError("There's already a firm with that name.");
    void run(async () => {
      await createFirm(clean);
      setName("");
    });
  };

  const mine = firms?.filter((f) => f.membership?.status === "active" && !f.archived) ?? [];
  const others = firms?.filter((f) => f.membership?.status !== "active" && !f.archived) ?? [];
  const archived = firms?.filter((f) => f.membership?.status === "active" && f.archived) ?? [];
  const problem = error ?? (loadError && `Couldn't load the firms: ${loadError}`);

  return (
    <Modal title="Firms" onClose={onClose}>
      <div className="space-y-5 text-sm">
        <p className="text-zinc-600 dark:text-zinc-400">
          Everyone in a firm sees and can change all of its patients. An admin of the firm has to accept you before you can see them.
        </p>
        {problem && (
          <p role="alert" className="text-rose-600 dark:text-rose-400">
            {problem}
          </p>
        )}

        {mine.map((f) => (
          <MyFirm key={f.id} firm={f} busy={busy} run={run} onOpen={() => onOpen(f.id)} />
        ))}

        {others.length > 0 && (
          <section>
            <h3 className="font-semibold">Join a firm</h3>
            <ul className="mt-1 divide-y divide-zinc-200 dark:divide-zinc-800">
              {others.map((f) => (
                <li key={f.id} className="flex items-center gap-2 py-2">
                  <span className="min-w-0 flex-1 break-words">{f.name}</span>
                  {f.membership ? (
                    <>
                      <span className="text-zinc-500">Waiting for an admin</span>
                      <button type="button" disabled={busy} onClick={() => void run(() => leaveFirm(f.id))} className={button}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => void run(() => askToJoin(f.id))} className={button}>
                      Ask to join
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        <form onSubmit={create} autoComplete="off">
          <label className="font-semibold">
            Create a firm
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={MAX_FIRM_NAME}
              placeholder="e.g. Firm A"
              className={`mt-1 font-normal ${inputClass}`}
            />
          </label>
          <button type="submit" disabled={busy || !firms || !name.trim()} className={`mt-2 ${primary}`}>
            Create firm
          </button>
        </form>

        {archived.length > 0 && (
          <ArchivedList
            what="firms"
            rows={archived.map((f) => ({ id: f.id, name: f.name, archived: f.archived!, onRestore: f.membership?.role === "admin" ? () => void run(() => setFirmArchived(f.id, false)) : undefined }))}
            whoRestores="An admin can restore it"
            busy={busy}
          />
        )}
      </div>
    </Modal>
  );
}

function MyFirm({ firm, busy, run, onOpen }: { firm: Firm; busy: boolean; run: Run; onOpen: () => void }) {
  const { user } = useAuth();
  const { data, error } = useFirmMembers(firm.id);
  const isAdmin = firm.membership?.role === "admin";
  const isOwner = useIsOwner();
  const active = data?.filter((m) => m.status === "active") ?? [];
  const waiting = data?.filter((m) => m.status === "pending") ?? [];
  // Someone has to be left to accept people.
  const lastAdmin = isAdmin && active.filter((m) => m.role === "admin").length === 1;

  const who = (m: FirmMember) => (
    <span className="min-w-48 flex-1 break-words">
      {m.name}
      {m.uid === user?.uid && " (you)"}
      {m.role === "admin" && <span className="ml-1.5 text-xs text-teal-700 dark:text-teal-300">Admin</span>}
      {!isAdmin && m.level && <span className="ml-1.5 text-xs text-indigo-700 dark:text-indigo-300">{LEVELS.find((l) => l.level === m.level)?.label}</span>}
      {m.email && m.email !== m.name && <span className="block text-xs text-zinc-500">{m.email}</span>}
    </span>
  );

  return (
    <section aria-label={firm.name} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
      <div className="flex items-center justify-between gap-2">
        <h3 className="min-w-0 break-words font-semibold">{firm.name}</h3>
        <button type="button" onClick={onOpen} className={button}>
          Show patients
        </button>
      </div>
      {error && <p className="mt-2 text-rose-600 dark:text-rose-400">Couldn&apos;t load the members: {error}</p>}

      {isAdmin && waiting.length > 0 && (
        <>
          <h4 className="mt-3 text-xs font-semibold text-amber-700 dark:text-amber-400">Waiting to join</h4>
          <ul>
            {waiting.map((m) => (
              <li key={m.uid} className="flex flex-wrap items-center gap-2 py-1.5">
                {who(m)}
                <button type="button" disabled={busy} onClick={() => void run(() => acceptMember(firm.id, m.uid))} className={button}>
                  Accept
                </button>
                <button type="button" disabled={busy} onClick={() => void run(() => removeMember(firm.id, m.uid))} className={button}>
                  Decline
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <h4 className="mt-3 text-xs font-semibold text-zinc-500">Members</h4>
      <ul>
        {active.map((m) => (
          <li key={m.uid} className="flex flex-wrap items-center gap-2 py-1.5">
            {who(m)}
            {isAdmin && (
              <select
                value={m.level ?? ""}
                disabled={busy}
                onChange={(e) => {
                  const level = (e.target.value || null) as Level | null;
                  void run(() => setMemberLevel(firm.id, m.uid, level));
                }}
                aria-label={`What ${m.name} is`}
                className={DATE_INPUT_CLASS}
              >
                <option value="">Student, intern…</option>
                {LEVELS.map((l) => (
                  <option key={l.level} value={l.level}>
                    {l.label}
                  </option>
                ))}
              </select>
            )}
            {isAdmin && m.uid !== user?.uid && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run(() => setMemberRole(firm.id, m.uid, m.role === "admin" ? "member" : "admin"))}
                  className={button}
                >
                  {m.role === "admin" ? "Remove as admin" : "Make admin"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (confirm(`Remove ${m.name} from ${firm.name}? They'll no longer see its patients.`)) void run(() => removeMember(firm.id, m.uid));
                  }}
                  className={button}
                >
                  Remove
                </button>
              </>
            )}
          </li>
        ))}
      </ul>

      {isAdmin && isOwner && data && <AddMember firm={firm} members={data} busy={busy} run={run} />}

      {isAdmin && <FirmBackup firm={firm.id} />}

      {data && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (confirm(`Archive ${firm.name}? Nobody in it will see its patients, until an admin restores it here.`)) void run(() => setFirmArchived(firm.id, true));
              }}
              className={button}
            >
              Archive firm
            </button>
          )}
          {lastAdmin ? (
            active.length > 1 && <p className="text-xs text-zinc-500">To leave, make someone else an admin first.</p>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (confirm(`Leave ${firm.name}? You'll no longer see its patients.`)) void run(() => leaveFirm(firm.id));
              }}
              className={button}
            >
              Leave firm
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** For the app's owner: put people who already use Ward Management in the firm. They don't have to ask or accept. */
function AddMember({ firm, members, busy, run }: { firm: Firm; members: FirmMember[]; busy: boolean; run: Run }) {
  const { data } = useAccessRequests();
  const [chosen, setChosen] = useState("");
  if (!data) return null;
  const people = data.filter((p) => p.status === "approved" && p.modules.ward && !members.some((m) => m.uid === p.uid));
  const person = people.find((p) => p.uid === chosen);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (person) void run(() => addMember(firm.id, person));
      }}
      className="mt-2"
    >
      <label className="text-xs font-semibold text-zinc-500" htmlFor={`add-to-${firm.id}`}>
        Add someone
      </label>
      {people.length > 0 && (
        <div className="mt-1 flex gap-2">
          <select id={`add-to-${firm.id}`} value={person ? chosen : ""} onChange={(e) => setChosen(e.target.value)} className={`min-w-0 flex-1 ${inputClass}`}>
            <option value="">Choose a person</option>
            {people.map((p) => (
              <option key={p.uid} value={p.uid}>
                {[p.displayName, p.email].filter(Boolean).join(", ") || p.uid}
              </option>
            ))}
          </select>
          <button type="submit" disabled={busy || !person} className={`shrink-0 ${button}`}>
            Add
          </button>
        </div>
      )}
      <p className="mt-1 text-xs text-zinc-500">
        {people.length === 0 && "Everyone with Ward Management is in this firm or has asked to join. "}Not listed? Switch on Ward Management for them under Settings → Access.
      </p>
    </form>
  );
}
