"use client";

import { authFetch } from "@/lib/firebase/auth-fetch";
import type { PushChoices, PushStatus } from "./types";

/** Push notifications on this device: the browser's own subscription, which the server keeps per person (server.ts). */

/** Null if this browser can do it, else why not. */
export function whyNoPush(): "iphone" | "unsupported" | null {
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window) return null;
  // iPads say they're a Mac, with a touch screen.
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
  return apple ? "iphone" : "unsupported";
}

async function ask<T>(body: object): Promise<T> {
  const res = await authFetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const answer = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(answer.error ?? `The server answered ${res.status}.`);
  return answer;
}

const registration = async () => ("serviceWorker" in navigator ? navigator.serviceWorker.getRegistration() : undefined);
const subscription = async () => (await registration())?.pushManager?.getSubscription() ?? null;

export const pushStatus = async () => ask<PushStatus>({ action: "status", endpoint: (await subscription())?.endpoint });

/** Call it straight from a click: iPhones only ask for permission then. */
export async function turnOnPush(publicKey: string) {
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications are blocked for this app in your browser or phone settings. Allow them there, then try again.");
  const worker = await registration();
  if (!worker) throw new Error("The app isn't ready yet. Reload the page and try again.");
  // One from before, perhaps someone else's: never two for the same device.
  await (await worker.pushManager.getSubscription())?.unsubscribe();
  const made = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  try {
    await ask({ action: "on", subscription: made.toJSON() });
  } catch (err) {
    await made.unsubscribe();
    throw err;
  }
}

export async function turnOffPush() {
  const made = await subscription();
  if (!made) return;
  await made.unsubscribe();
  await ask({ action: "off", endpoint: made.endpoint });
}

/** Before signing out. Doesn't hold that up when there's no connection: the subscription itself is gone by then. */
export const leavePush = () => Promise.race([turnOffPush().catch(() => undefined), new Promise<void>((done) => setTimeout(done, 3000))]);

export const choosePush = (choices: PushChoices) => ask({ action: "choose", choices });
export const testPush = async () => ask({ action: "test", endpoint: (await subscription())?.endpoint });
