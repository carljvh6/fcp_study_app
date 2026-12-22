import "server-only";
import { createHash } from "node:crypto";
import { FieldValue, getFirestore, type DocumentSnapshot, type Firestore } from "firebase-admin/firestore";
import type { DecodedIdToken } from "firebase-admin/auth";
import { generateVAPIDKeys, sendNotification, WebPushError } from "web-push";
import { adminApp } from "@/lib/firebase/admin";
import { firebaseConfig } from "@/lib/firebase/config";
import type { StoredLifeItem } from "@/lib/life/items";
import type { SharedList, SharedRows } from "@/lib/life/shared";
import { groupNotices, toLines } from "@/lib/notifications/describe";
import { markedDone, WORK_KINDS, type FollowUp, type WorkItem } from "@/lib/ward/types";
import { ALL_ON, FOLLOW_UP, type PushChoice, type PushChoices, type PushEvent, type PushStatus, type PushSubscriptionKeys } from "./types";

/**
 * Push notifications (Web Push). Two collections only the server reads and writes (firestore.rules
 * let no browser near them), with App Hosting's own credentials:
 *   push/{uid}: email, choices, devices.{id} (the browser's subscription), endpoints (of all of them)
 *   server/webPush: the key pair that shows the pushes come from this app, made on first use
 * The browser only says what it did (PushEvent). What's in the push, who gets it and whether the
 * sender may do that all come from the database. Nothing about a patient goes in one: they show on locked screens.
 */
type Device = PushSubscriptionKeys & { at: string };
type PushDoc = { email: string | null; choices?: PushChoices; devices?: Record<string, Device>; endpoints?: string[] };
type Push = { title: string; body: string; url: string };

const MAX_DEVICES = 10;
const MAX_ITEMS = 100;
/** Where browsers' pushes go. The server sends requests to these addresses, so not to just any. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];

let db: Firestore | undefined;
const store = () => (db ??= getFirestore(adminApp()));
const pushDoc = (uid: string) => store().collection("push").doc(uid);
const deviceId = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex").slice(0, 32);
const emailOf = (user: DecodedIdToken) => (user.email && user.email_verified ? user.email.toLowerCase() : null);
const nameOf = (user: DecodedIdToken) => String(user.name || user.email || "Someone").slice(0, 100);

type Keys = { publicKey: string; privateKey: string };
let keys: Keys | undefined;
async function vapidKeys(): Promise<Keys> {
  if (keys) return keys;
  const ref = store().doc("server/webPush");
  // Once and for all: with another pair, every device would have to be switched on again.
  keys = await store().runTransaction(async (t) => {
    const saved = (await t.get(ref)).data() as Keys | undefined;
    if (saved) return saved;
    const made = generateVAPIDKeys();
    t.create(ref, made);
    return made;
  });
  return keys;
}

/** Which of these people are approved and have the module now, whatever they had when they switched it on. */
async function having(module: "canUseWard" | "canUseLife", uids: string[]): Promise<Set<string>> {
  if (uids.length === 0) return new Set();
  const docs = await store().getAll(...uids.map((uid) => store().collection("access").doc(uid)));
  const may = docs.filter((d) => d.get("status") === "approved" && d.get(module) === true).map((d) => d.id);
  return new Set([...may, ...uids.filter((uid) => uid === process.env.NEXT_PUBLIC_OWNER_UID)]);
}

/** Whether someone has a module that has notifications. */
export async function mayPush(uid: string) {
  const [ward, life] = await Promise.all([having("canUseWard", [uid]), having("canUseLife", [uid])]);
  return ward.has(uid) || life.has(uid);
}

export async function status(uid: string, endpoint: string | undefined): Promise<PushStatus> {
  const [{ publicKey }, snap] = await Promise.all([vapidKeys(), pushDoc(uid).get()]);
  const saved = snap.data() as PushDoc | undefined;
  return { publicKey, choices: { ...ALL_ON, ...saved?.choices }, here: !!endpoint && !!saved?.endpoints?.includes(endpoint) };
}

export function validSubscription(value: unknown): PushSubscriptionKeys | null {
  const { endpoint, keys: k } = (value ?? {}) as Partial<PushSubscriptionKeys>;
  if (typeof endpoint !== "string" || endpoint.length > 2000 || typeof k?.p256dh !== "string" || typeof k.auth !== "string" || k.p256dh.length > 200 || k.auth.length > 100) return null;
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.port || !PUSH_HOSTS.some((h) => h.test(url.hostname))) return null;
  } catch {
    return null;
  }
  return { endpoint, keys: { p256dh: k.p256dh, auth: k.auth } };
}

const withDevices = (devices: Record<string, Device>) => ({ devices, endpoints: Object.values(devices).map((d) => d.endpoint) });

export async function addDevice(user: DecodedIdToken, subscription: PushSubscriptionKeys) {
  const others = await store().collection("push").where("endpoints", "array-contains", subscription.endpoint).get();
  await Promise.all(others.docs.filter((d) => d.id !== user.uid).map((d) => dropDevice(d.id, subscription.endpoint)));
  const ref = pushDoc(user.uid);
  await store().runTransaction(async (t) => {
    const saved = (await t.get(ref)).data() as PushDoc | undefined;
    const devices = { ...saved?.devices, [deviceId(subscription.endpoint)]: { ...subscription, at: new Date().toISOString() } };
    const latest = Object.entries(devices).sort(([, a], [, b]) => b.at.localeCompare(a.at));
    t.set(ref, { email: emailOf(user), choices: { ...ALL_ON, ...saved?.choices }, ...withDevices(Object.fromEntries(latest.slice(0, MAX_DEVICES))) });
  });
}

export async function dropDevice(uid: string, endpoint: string) {
  const id = deviceId(endpoint);
  await pushDoc(uid)
    .update({ [`devices.${id}`]: FieldValue.delete(), endpoints: FieldValue.arrayRemove(endpoint) })
    .catch((err: { code?: number }) => {
      // 5: there's no such document, so nothing to drop.
      if (err.code !== 5) throw err;
    });
}

export const choose = (user: DecodedIdToken, choices: PushChoices) => pushDoc(user.uid).set({ email: emailOf(user), choices }, { merge: true });

/** Returns how many devices the push services accepted it for. */
async function sendTo(uid: string, devices: Device[], push: Push): Promise<number> {
  const vapidDetails = { subject: `https://${firebaseConfig.authDomain}`, ...(await vapidKeys()) };
  const payload = JSON.stringify({ title: push.title.slice(0, 100), body: push.body.slice(0, 500), url: push.url });
  const sent = await Promise.all(
    devices.map(async ({ endpoint, keys: k }) => {
      try {
        await sendNotification({ endpoint, keys: k }, payload, { vapidDetails, TTL: 24 * 60 * 60, urgency: "high", timeout: 10_000 });
        return true;
      } catch (err) {
        const code = err instanceof WebPushError ? err.statusCode : null;
        // The app was removed there, or its permission taken away.
        if (code === 404 || code === 410) await dropDevice(uid, endpoint);
        else console.warn("Couldn't send a push:", code ?? err);
        return false;
      }
    }),
  );
  return sent.filter(Boolean).length;
}

export async function sendTest(uid: string, endpoint: string | undefined): Promise<boolean> {
  const saved = (await pushDoc(uid).get()).data() as PushDoc | undefined;
  const device = Object.values(saved?.devices ?? {}).find((d) => d.endpoint === endpoint);
  if (!device) return false;
  return (await sendTo(uid, [device], { title: "It works", body: "You'll get your notifications on this device.", url: "/notifications" })) > 0;
}

/** Send to those of these people who want it and may still see it. `push`: null when there's nothing for someone. */
async function deliver(
  docs: DocumentSnapshot[],
  module: "canUseWard" | "canUseLife",
  push: (uid: string, wants: (choice: PushChoice) => boolean) => Push | null,
) {
  const people = docs.filter((d) => Object.keys((d.data() as PushDoc | undefined)?.devices ?? {}).length > 0);
  const allowed = await having(module, people.map((d) => d.id));
  let sent = 0;
  await Promise.all(
    people.map(async (d) => {
      if (!allowed.has(d.id)) return;
      const { choices, devices } = d.data() as PushDoc;
      const message = push(d.id, (choice) => choices?.[choice] !== false);
      if (message) sent += await sendTo(d.id, Object.values(devices ?? {}), message);
    }),
  );
  // For the logs, with nothing personal: where it stops when someone misses a push.
  console.info(`Push: ${docs.length} of the others use pushes, ${people.length} on a device, ${allowed.size} may see it, sent to ${sent} devices.`);
}

export async function handle(user: DecodedIdToken, event: PushEvent) {
  if ("list" in event) await inList(user, event);
  else await inFirm(user, event);
}

async function inList(user: DecodedIdToken, event: Extract<PushEvent, { list: string }>) {
  const ref = store().collection("lifeLists").doc(event.list);
  const list = { ...(await ref.get()).data(), id: event.list } as SharedList;
  const email = emailOf(user);
  if (!email || !list.emails?.includes(email) || !(await having("canUseLife", [user.uid])).has(user.uid)) return;
  const url = `/life?show=${encodeURIComponent(list.name ? list.id : "all")}`;

  if ("person" in event) {
    if (list.owner !== user.uid || !list.emails.includes(event.person) || event.person === email) return;
    const { docs } = await store().collection("push").where("email", "==", event.person).get();
    const body = list.name ? `${nameOf(user)} added you to ${list.name}` : `${nameOf(user)} shared a list with you`;
    return deliver(docs, "canUseLife", (_, wants) => (wants("added") ? { title: "Life Admin", body, url } : null));
  }

  const others = list.emails.filter((e) => e !== email);
  const ids = Object.keys(event.items).slice(0, MAX_ITEMS);
  if (others.length === 0 || ids.length === 0) return;
  const { docs } = await store().collection("push").where("email", "in", others).get();
  if (docs.length === 0) return;
  const read = async (some: string[]) =>
    some.length === 0 ? [] : (await store().getAll(...some.map((id) => ref.collection("items").doc(id)))).flatMap((d) => (d.exists ? [{ ...(d.data() as StoredLifeItem), id: d.id }] : []));
  // Only what the sender really did, with the name on their own account.
  const by = nameOf(user);
  const rows = (await read(ids)).map((r) => ({
    ...r,
    added: event.items[r.id] === "added" && r.added?.uid === user.uid ? { ...r.added, by } : null,
    changed: event.items[r.id] === "changed" && r.changed?.uid === user.uid ? { ...r.changed, by } : null,
  }));
  // The lists they're in, for their names.
  const known = new Set(ids);
  const parents = await read([...new Set(rows.flatMap((r) => (r.parentId && !known.has(r.parentId) ? [r.parentId] : [])))]);
  const shared: SharedRows = { list, rows: [...rows, ...parents.map((p) => ({ ...p, added: null, changed: null }))] };
  await deliver(docs, "canUseLife", (uid, wants) => {
    if (uid === user.uid) return null;
    const notices = groupNotices(shared, uid).filter((n) => wants(n.id.startsWith("change:") ? "changes" : "items"));
    if (notices.length === 0) return null;
    const lines = toLines(notices, []).map((l) => (l.names ? `${l.text}: ${l.names}` : l.text));
    const body = [...lines.slice(0, 4), ...(lines.length > 4 ? [`and ${lines.length - 4} more`] : [])].join("\n");
    return { title: list.name ?? "Life Admin", body, url };
  });
}

async function inFirm(user: DecodedIdToken, event: Extract<PushEvent, { firm: string }>) {
  const ref = store().collection("firms").doc(event.firm);
  const [firm, me, may] = await Promise.all([ref.get(), ref.collection("members").doc(user.uid).get(), having("canUseWard", [user.uid])]);
  if (!firm.exists || me.get("status") !== "active" || !may.has(user.uid)) return;
  const name = String(firm.get("name"));
  const url = `/ward?show=${encodeURIComponent(event.firm)}`;

  if ("person" in event) {
    if (me.get("role") !== "admin" || event.person === user.uid) return;
    const member = await ref.collection("members").doc(event.person).get();
    if (member.get("status") !== "active") return;
    return deliver([await pushDoc(event.person).get()], "canUseWard", (_, wants) => (wants("added") ? { title: "Ward Management", body: `You're now in ${name}`, url } : null));
  }

  const members = await ref.collection("members").where("status", "==", "active").get();
  const others = members.docs.map((d) => d.id).filter((uid) => uid !== user.uid);
  const wanted = event.work.slice(0, MAX_ITEMS);
  if (others.length === 0 || wanted.length === 0) return;
  const patients = await store().getAll(...[...new Set(wanted.map((w) => w.patient))].map((id) => ref.collection("patients").doc(id)));
  const work = new Map(patients.filter((p) => !p.get("deleted")).map((p) => [p.id, (p.get("work") ?? {}) as Record<string, WorkItem | undefined>]));
  const added = wanted.flatMap(({ patient, id, done }) => {
    const item = work.get(patient)?.[id];
    return item && !item.deleted && !done && !item.doneAt && item.added?.uid === user.uid ? [item] : [];
  });
  // Each once, also when it was ticked off, unticked and ticked off again.
  const doneIds = [...new Map(wanted.flatMap((w) => (w.done ? [[`${w.patient}/${w.id}`, w] as const] : []))).values()];
  const done = doneIds.flatMap(({ patient, id }) => {
    const item = id === FOLLOW_UP ? (patients.find((p) => p.id === patient)?.get("left.followUp") as FollowUp | null | undefined) : work.get(patient)?.[id];
    return item && !("deleted" in item && item.deleted) && markedDone(item)?.uid === user.uid ? [item] : [];
  });
  if (added.length === 0 && done.length === 0) return;
  // The kinds only: what's typed in could name a patient.
  const kinds = (items: (WorkItem | FollowUp)[]) =>
    [...WORK_KINDS.filter((k) => items.some((w) => w.kind === k.kind)).map((k) => k.label.toLowerCase()), ...(items.some((w) => !WORK_KINDS.some((k) => k.kind === w.kind)) ? ["follow-up"] : [])].join(", ");
  const addedText = added.length > 0 && `${nameOf(user)} added ${added.length === 1 ? "ward work" : `${added.length} things to do`}: ${kinds(added)}`;
  const doneText = done.length > 0 && `${nameOf(user)} ticked off ${done.length === 1 ? "ward work" : `${done.length} things`}: ${kinds(done)}`;
  const docs = await store().getAll(...others.map(pushDoc));
  await deliver(docs, "canUseWard", (_, wants) => {
    const body = [wants("work") && addedText, wants("workDone") && doneText].filter(Boolean).join("\n");
    return body ? { title: name, body, url } : null;
  });
}
