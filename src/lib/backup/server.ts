import "server-only";
import { getFirestore, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import type { DecodedIdToken } from "firebase-admin/auth";
import { createTransport } from "nodemailer";
import { adminApp } from "@/lib/firebase/admin";
import { dayOf } from "@/lib/due";
import { toWork, type Patient, type StoredPatient } from "@/lib/ward/types";
import { formatTime, recordsPdf } from "./pdf";
import { BACKUP_HOUR, BACKUP_ZONE, type BackupPart, type BackupParts, type BackupStatus } from "./types";

/**
 * A firm's records, emailed to its admins every day at 18:00, with the same file in a bucket that's apart
 * from the database, and to download at any time. Two places
 * that only the server reads and writes (firestore.rules let no browser near them):
 *   backups/{firmId}: off, and how the latest daily one went
 *   server/mail: the Gmail address it's sent from, with its app password
 */
type Daily = BackupParts & { day: string; at: string; busy: boolean };
type BackupDoc = { off?: boolean; daily?: Daily };
type Mail = { user: string; pass: string };

/** Only for these files: not in the database's region, no browser gets in, and it deletes them after 30 days (README, "Daily backup"). */
const BUCKET = "fcp-study-app-ward-backups";

/** Pictures of stickers in one file, at most: an email holds 25 MB, and it grows by a third on the way. */
const MAX_STICKERS = 14 * 1024 * 1024;
/** Longer than sending can take: after that, it must have been cut off. */
const STUCK_MS = 10 * 60_000;

let db: Firestore | undefined;
const store = () => (db ??= getFirestore(adminApp()));
const mailDoc = () => store().doc("server/mail");
const backupDoc = (firm: string) => store().collection("backups").doc(firm);
const firmDoc = (firm: string) => store().collection("firms").doc(firm);

export const isOwner = (user: DecodedIdToken) => !!process.env.NEXT_PUBLIC_OWNER_UID && user.uid === process.env.NEXT_PUBLIC_OWNER_UID;

/** The firm's admins who still have Ward Management. */
async function adminsOf(firm: string) {
  const { docs } = await firmDoc(firm).collection("members").where("status", "==", "active").where("role", "==", "admin").get();
  if (docs.length === 0) return [];
  const access = await store().getAll(...docs.map((d) => store().collection("access").doc(d.id)));
  return docs.flatMap((d, i) => {
    const may = d.id === process.env.NEXT_PUBLIC_OWNER_UID || (access[i].get("status") === "approved" && access[i].get("canUseWard") === true);
    return may ? [{ uid: d.id, email: (d.get("email") as string | null) ?? null }] : [];
  });
}
const emails = (admins: { email: string | null }[]) => [...new Set(admins.flatMap((a) => (a.email ? [a.email] : [])))];

export const isAdminOf = async (user: DecodedIdToken, firm: string) => (await adminsOf(firm)).some((a) => a.uid === user.uid);

export async function status(firm: string): Promise<BackupStatus> {
  const [saved, mail, admins] = await Promise.all([backupDoc(firm).get(), mailDoc().get(), adminsOf(firm)]);
  const { off, daily } = (saved.data() ?? {}) as BackupDoc;
  return {
    on: !off,
    to: emails(admins),
    last: daily && !daily.busy ? { at: daily.at, mail: daily.mail, copy: daily.copy } : null,
    from: (mail.get("user") as string | undefined) ?? null,
  };
}

export const setOn = (firm: string, on: boolean) => backupDoc(firm).set({ off: !on }, { merge: true });

const transport = ({ user, pass }: Mail) =>
  createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass }, connectionTimeout: 15_000, socketTimeout: 60_000 });

/** Save the address to send from, once Gmail accepts it. */
export async function setMail(user: string, pass: string) {
  // Google shows it in groups of four.
  const mail = { user: user.trim(), pass: pass.replace(/\s/g, "") };
  await transport(mail).verify();
  await mailDoc().set(mail);
}

async function readPatients(firm: DocumentReference): Promise<Patient[]> {
  const { docs } = await firm.collection("patients").get();
  return docs
    .map((d) => {
      const { dischargedAt, work, pictures, left, ...data } = d.data() as StoredPatient;
      return {
        ...data,
        id: d.id,
        ...toWork(work),
        pictures: Object.entries(pictures ?? {}).map(([id, picture]) => ({ id, ...picture })),
        left: left ?? (dischargedAt ? { how: "discharged" as const, on: dayOf(dischargedAt) } : null),
      };
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export type Records = { firm: string; patients: number; file: Buffer; name: string; at: Date };

/** Everything on the firm's list, as a PDF; null if there's no such firm. */
export async function records(firmId: string): Promise<Records | null> {
  const ref = firmDoc(firmId);
  const [firm, patients] = await Promise.all([ref.get(), readPatients(ref)]);
  if (!firm.exists) return null;
  const at = new Date();
  // Those on a ward first, while there's room.
  const wanted = patients.filter((p) => p.stickerAt).sort((a, b) => Number(!!a.left) - Number(!!b.left));
  const stickers = new Map<string, Buffer>();
  let size = 0;
  for (let i = 0; i < wanted.length && size < MAX_STICKERS; i += 10) {
    const some = await store().getAll(...wanted.slice(i, i + 10).map((p) => ref.collection("stickers").doc(p.id)));
    for (const d of some) {
      const image = d.get("image") as Buffer | undefined;
      if (!image || size + image.length > MAX_STICKERS) continue;
      size += image.length;
      stickers.set(d.id, image);
    }
  }
  const name = String(firm.get("name"));
  return {
    firm: name,
    patients: patients.filter((p) => !p.deleted).length,
    file: await recordsPdf(name, patients, stickers, at),
    name: `${name.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "Firm"} ${localTime(at).day}.pdf`,
    at,
  };
}

/** Returns false if there's no address to send from yet. */
export async function mailRecords({ firm, patients, file, name, at }: Records, to: string[]): Promise<boolean> {
  const mail = (await mailDoc().get()).data() as Mail | undefined;
  if (!mail) return false;
  await transport(mail).sendMail({
    from: { name: "Ward Management", address: mail.user },
    to,
    subject: `${firm}: records of ${formatTime(at)}`,
    text: `The records of ${firm} are attached: ${patients} ${patients === 1 ? "patient" : "patients"}, as they were on ${formatTime(at)}.\n\nThey hold patients' details, so keep this email private.\n\nYou get this because you're an admin of ${firm}. You can switch it off in Ward Management, under Firms.`,
    attachments: [{ filename: name, content: file, contentType: "application/pdf" }],
  });
  return true;
}

/** Returns false if the bucket hasn't been made. A new name each time: the server may add files there, not replace or delete them. */
async function saveCopy(firmId: string, { file, at }: Records): Promise<boolean> {
  try {
    await getStorage(adminApp())
      .bucket(BUCKET)
      .file(`${firmId}/${at.toISOString()}.pdf`)
      .save(file, { contentType: "application/pdf", resumable: false });
    return true;
  } catch (err) {
    if ((err as { code?: number }).code === 404) return false;
    throw err;
  }
}

function localTime(at: Date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: BACKUP_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(at).map((p) => [p.type, p.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/** Take today's turn for a firm; null if someone else is busy with it. Else what's been done today, and whether its email is on. */
const claim = (firm: string, day: string, at: Date) =>
  store().runTransaction(async (t): Promise<(BackupParts & { on: boolean }) | null> => {
    const { off, daily } = ((await t.get(backupDoc(firm))).data() ?? {}) as BackupDoc;
    const today = daily?.day === day ? daily : null;
    if (today?.busy && at.getTime() - Date.parse(today.at) < STUCK_MS) return null;
    const parts: BackupParts = { mail: today?.mail ?? "off", copy: today?.copy ?? "off" };
    if (parts.mail === "ok" && parts.copy === "ok") return null;
    t.set(backupDoc(firm), { daily: { ...parts, day, at: at.toISOString(), busy: true } satisfies Daily }, { merge: true });
    return { ...parts, on: !off };
  });

/** One part of a backup: "off" if it's not set up. */
async function attempt(what: string, part: () => Promise<boolean>): Promise<BackupPart> {
  try {
    return (await part()) ? "ok" : "off";
  } catch (err) {
    console.error(`Backup: couldn't ${what}:`, err instanceof Error ? err.message : err);
    return "failed";
  }
}

/**
 * Do today's backups that haven't been done yet. Before 18:00 there are none, and each is emailed and
 * saved once, so it doesn't matter who calls this or how often; what failed is tried again the next time.
 */
export async function backUp(): Promise<{ failed: number }> {
  const { day, hour } = localTime(new Date());
  if (hour < BACKUP_HOUR) return { failed: 0 };
  const { docs } = await store().collection("firms").select("archived").get();
  const count = { mailed: 0, copied: 0, failed: 0 };
  for (const doc of docs) {
    const { id } = doc;
    const today = await claim(id, day, new Date());
    if (!today) continue;
    let { mail, copy } = today;
    try {
      const made = await records(id);
      if (made && made.patients > 0) {
        // An archived firm only stays in the bucket, which drops old copies: nobody needs it by email every day.
        const to = today.on && !doc.get("archived") && mail !== "ok" ? emails(await adminsOf(id)) : [];
        if (copy !== "ok" && (copy = await attempt("save a copy", () => saveCopy(id, made))) === "ok") count.copied++;
        if (to.length > 0 && (mail = await attempt("email a firm's records", () => mailRecords(made, to))) === "ok") count.mailed++;
      }
    } catch (err) {
      console.error("Backup: couldn't make a firm's records:", err instanceof Error ? err.message : err);
      mail = mail === "ok" ? mail : "failed";
      copy = copy === "ok" ? copy : "failed";
    }
    if (mail === "failed" || copy === "failed") count.failed++;
    await backupDoc(id).set({ daily: { day, at: new Date().toISOString(), busy: false, mail, copy } satisfies Daily }, { merge: true });
  }
  console.info(`Backup: ${docs.length} firms, ${count.mailed} emailed, ${count.copied} saved in the bucket, ${count.failed} with a failure.`);
  return { failed: count.failed };
}
