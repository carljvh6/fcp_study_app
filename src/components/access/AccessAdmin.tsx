"use client";

import { useState } from "react";
import { useIsOwner } from "@/components/auth/AuthGate";
import { decideAccess, deleteAccessRequest, setCanReadBooks, setModule, useAccessRequests } from "@/lib/access/client";
import type { AccessRequest, AccessStatus, ModuleName } from "@/lib/access/types";

const STATUS_LABEL: Record<AccessStatus, string> = {
  pending: "Waiting",
  approved: "Approved",
  denied: "Denied",
  revoked: "Revoked",
};

const STATUS_CLASS: Record<AccessStatus, string> = {
  pending: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  approved: "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200",
  denied: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  revoked: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
};

const MODULES: { name: ModuleName; label: string }[] = [
  { name: "study", label: "FCP Study" },
  { name: "ward", label: "Ward Management" },
];

const button =
  "rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800";
const primary = "rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "");

/** The owner's list of access requests. Others see nothing (and the rules wouldn't let them read it). */
export function AccessAdmin() {
  const isOwner = useIsOwner();
  if (!isOwner) return <p className="text-sm text-zinc-500">Only the app&apos;s owner can see this tab.</p>;
  return <RequestList />;
}

function RequestList() {
  const { data, error } = useAccessRequests();
  if (error) return <p className="text-sm text-red-600 dark:text-red-400">Couldn&apos;t load the requests: {error}</p>;
  if (!data) return <p className="text-sm text-zinc-500">Loading…</p>;
  if (data.length === 0)
    return (
      <p className="text-sm text-zinc-500">
        No requests yet. Send someone the app&apos;s link: after signing in with Google they can ask for access, and
        their request shows here.
      </p>
    );
  const pending = data.filter((r) => r.status === "pending").length;
  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {pending > 0 ? `${pending} waiting · ` : ""}
        {data.filter((r) => r.status === "approved").length} approved · {data.length} in all
      </p>
      <ul className="space-y-3">
        {data.map((r) => (
          <RequestRow key={r.uid} request={r} />
        ))}
      </ul>
    </div>
  );
}

function RequestRow({ request: r }: { request: AccessRequest }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = (fn: () => Promise<unknown>) => async () => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  };

  const noModule = !r.modules.study && !r.modules.ward;
  const name = r.displayName ?? r.email ?? r.uid;
  return (
    <li className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-start gap-3">
        {r.photoURL ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={r.photoURL} alt="" width={36} height={36} referrerPolicy="no-referrer" className="h-9 w-9 rounded-full" />
        ) : (
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-200 text-sm font-semibold dark:bg-zinc-800">
            {name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{name}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLASS[r.status]}`}>{STATUS_LABEL[r.status]}</span>
          </div>
          {r.email && r.displayName && <p className="text-sm text-zinc-500 dark:text-zinc-400">{r.email}</p>}
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Asked {when(r.requestedAt)}
            {r.decidedAt && r.status !== "pending" ? ` · ${STATUS_LABEL[r.status].toLowerCase()} ${when(r.decidedAt)}` : ""}
          </p>
          {r.message && <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-700 dark:text-zinc-300">“{r.message}”</p>}
        </div>
      </div>
      <fieldset className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <legend className="sr-only">What {name} can use</legend>
        {MODULES.map((m) => (
          <label key={m.name} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={r.modules[m.name]}
              disabled={busy}
              onChange={(e) => void run(() => setModule(r.uid, m.name, e.target.checked))()}
              className="h-4 w-4 accent-teal-600"
            />
            {m.label}
          </label>
        ))}
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={r.modules.study && r.canReadBooks}
            disabled={busy || !r.modules.study}
            onChange={(e) => void run(() => setCanReadBooks(r.uid, e.target.checked))()}
            className="h-4 w-4 accent-teal-600"
          />
          Can read textbooks
        </label>
        {noModule && <span className="text-amber-700 dark:text-amber-400">Tick at least one module.</span>}
      </fieldset>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {r.status !== "approved" && (
          <button type="button" disabled={busy || noModule} onClick={run(() => decideAccess(r.uid, "approved"))} className={primary}>
            Approve
          </button>
        )}
        {r.status === "pending" && (
          <button type="button" disabled={busy} onClick={run(() => decideAccess(r.uid, "denied"))} className={button}>
            Deny
          </button>
        )}
        {r.status === "approved" && (
          <button type="button" disabled={busy} onClick={run(() => decideAccess(r.uid, "revoked"))} className={button}>
            Revoke
          </button>
        )}
        {r.status !== "approved" && r.status !== "pending" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (confirm(`Remove ${name}'s request? They can then ask again. Their own data stays in Firestore.`))
                void run(() => deleteAccessRequest(r.uid))();
            }}
            className="ml-auto text-sm text-zinc-500 hover:text-red-600"
          >
            Remove request
          </button>
        )}
      </div>
      {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </li>
  );
}
