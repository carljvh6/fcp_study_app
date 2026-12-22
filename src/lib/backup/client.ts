"use client";

import { authFetch } from "@/lib/firebase/auth-fetch";
import type { BackupStatus } from "./types";

/** A firm's daily backup, for its admins. The server makes and sends it (server.ts). */
async function ask(body: object): Promise<Response> {
  const res = await authFetch("/api/backup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (res.ok) return res;
  const { error } = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Error(error ?? `The server answered ${res.status}.`);
}

export const backupStatus = async (firm: string) => (await (await ask({ action: "status", firm })).json()) as BackupStatus;
export const switchBackup = (firm: string, on: boolean) => ask({ action: on ? "on" : "off", firm });
/** Email it to yourself now. */
export const sendBackup = (firm: string) => ask({ action: "send", firm });
export const setBackupMail = (user: string, pass: string) => ask({ action: "mail", user, pass });

export async function downloadBackup(firm: string) {
  const res = await ask({ action: "download", firm });
  const name = res.headers.get("Content-Disposition")?.match(/filename\*=UTF-8''(.+)$/)?.[1];
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name ? decodeURIComponent(name) : "records.pdf";
  link.click();
  // Not right away: Safari still has to read it.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
