"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useIsOwner } from "@/components/auth/AuthGate";
import { inputClass } from "@/components/uploads/shared";
import { backupStatus, downloadBackup, sendBackup, setBackupMail, switchBackup } from "@/lib/backup/client";
import type { BackupPart, BackupStatus } from "@/lib/backup/types";
import { formatMoment } from "@/lib/due";

const button =
  "rounded-md border border-zinc-300 px-2.5 py-1 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";

const MAILED: Record<BackupPart, string> = { ok: "emailed", failed: "the email couldn't be sent", off: "not emailed" };
const COPIED: Record<BackupPart, string> = { ok: "second copy saved", failed: "the second copy couldn't be saved", off: "no second copy" };

/** For a firm's admins: its records by email every day, or as a file now. */
export function FirmBackup({ firm }: { firm: string }) {
  const isOwner = useIsOwner();
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; failed?: boolean } | null>(null);
  const [settingUp, setSettingUp] = useState(false);

  useEffect(() => {
    let gone = false;
    backupStatus(firm)
      .then((s) => !gone && setStatus(s))
      .catch((err: Error) => !gone && setMessage({ text: err.message, failed: true }));
    return () => {
      gone = true;
    };
  }, [firm]);

  const run = async (doing: string, action: () => Promise<unknown>, done?: string) => {
    setBusy(doing);
    setMessage(null);
    try {
      await action();
      setStatus(await backupStatus(firm));
      if (done) setMessage({ text: done });
      return true;
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : String(err), failed: true });
      return false;
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-label="Backup" className="mt-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
      <h4 className="text-xs font-semibold text-zinc-500">Backup of all patients</h4>
      {status && (
        <label className="flex cursor-pointer items-start gap-2 py-1.5">
          <input
            type="checkbox"
            checked={status.on}
            disabled={!!busy}
            onChange={(e) => void run("switch", () => switchBackup(firm, e.target.checked))}
            className="mt-0.5 h-4 w-4 shrink-0 accent-teal-600"
          />
          <span className="min-w-0 break-words">
            Email it to the firm&apos;s admins every day at 18:00
            <span className="block text-xs text-zinc-500">{status.to.join(", ")}</span>
          </span>
        </label>
      )}
      {status && !status.from && <p className="mb-2 text-xs text-amber-700 dark:text-amber-400">{isOwner ? "Not sent yet: first set up the address to send from." : "Not sent yet: the app's owner still has to set up sending."}</p>}
      {status?.last && (
        <p className={`mb-2 text-xs ${status.last.mail === "failed" || status.last.copy === "failed" ? "text-rose-600 dark:text-rose-400" : "text-zinc-500"}`}>
          Last one {formatMoment(status.last.at)}: {MAILED[status.last.mail]}, {COPIED[status.last.copy]}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!!busy} onClick={() => void run("download", () => downloadBackup(firm))} className={button}>
          {busy === "download" ? "Making it…" : "Download now"}
        </button>
        {status?.from && (
          <button type="button" disabled={!!busy} onClick={() => void run("send", () => sendBackup(firm), "Sent to your own address.")} className={button}>
            {busy === "send" ? "Sending…" : "Email it to me now"}
          </button>
        )}
        {status && isOwner && !settingUp && (
          <button type="button" disabled={!!busy} onClick={() => setSettingUp(true)} className={button}>
            {status.from ? "Change sending address" : "Set up sending"}
          </button>
        )}
      </div>
      {settingUp && (
        <MailForm
          from={status?.from ?? ""}
          busy={!!busy}
          onSave={(user, pass) => void run("mail", () => setBackupMail(user, pass), "Saved. Try it with “Email it to me now”.").then((ok) => ok && setSettingUp(false))}
          onCancel={() => setSettingUp(false)}
        />
      )}
      {message && (
        <p role={message.failed ? "alert" : "status"} className={`mt-2 ${message.failed ? "text-rose-600 dark:text-rose-400" : "text-teal-700 dark:text-teal-300"}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}

/** For the app's owner: the Gmail account that all firms' backups are sent from. */
function MailForm({ from, busy, onSave, onCancel }: { from: string; busy: boolean; onSave: (user: string, pass: string) => void; onCancel: () => void }) {
  const [user, setUser] = useState(from);
  const [pass, setPass] = useState("");
  const save = (e: FormEvent) => {
    e.preventDefault();
    onSave(user, pass);
  };
  return (
    <form onSubmit={save} autoComplete="off" className="mt-3 space-y-2 rounded-md bg-zinc-50 p-3 dark:bg-zinc-950">
      <label className="block font-medium">
        Gmail address to send from
        <input type="email" required value={user} onChange={(e) => setUser(e.target.value)} className={`mt-1 font-normal ${inputClass}`} />
      </label>
      <label className="block font-medium">
        App password
        <input type="password" required autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)} className={`mt-1 font-normal ${inputClass}`} />
      </label>
      <p className="text-xs text-zinc-500">
        Not your normal password: make one for this app at{" "}
        <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer" className="underline">
          myaccount.google.com/apppasswords
        </a>
        . Google only offers it with 2-Step Verification on. All firms&apos; backups are sent from this address.
      </p>
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50">
          {busy ? "Checking…" : "Save"}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className={button}>
          Cancel
        </button>
      </div>
    </form>
  );
}
