import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import PDFDocument from "pdfkit";
import { REPEATS } from "@/lib/due";
import { checksOf, describeBirth, flagsOf, FOLLOW_UPS, LEFT_KINDS, LEVELS, patientName, seenDays, sortWork, TEAM_LEVELS, TIMINGS, wardsOf, WORK_KINDS, type Patient, type WorkItem } from "@/lib/ward/types";
import type { Deleted } from "@/lib/ward/firms";
import { BACKUP_ZONE } from "./types";

/** A firm's patients with their ward work as a PDF, to read or print without the app. */

// Fonts of its own: a PDF's built-in ones lack characters such as ≥ and →. next.config.ts takes them along to the server.
const font = (name: string) => readFile(path.join(process.cwd(), "src/lib/backup/fonts", name));

export const formatTime = (at: string | Date) =>
  new Date(at).toLocaleString("en-ZA", { timeZone: BACKUP_ZONE, weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const formatDate = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-ZA", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" });

const describeDeleted = ({ at, by }: Deleted) => `deleted ${formatTime(at)}${by ? ` by ${by}` : ""}`;

function describeWork(w: WorkItem) {
  const details = [
    WORK_KINDS.find((k) => k.kind === w.kind)?.label,
    w.due && `due ${formatDate(w.due)}`,
    w.kind === "procedure" && TIMINGS.find((t) => t.timing === w.timing)?.label.toLowerCase(),
    w.level && `for ${LEVELS.find((l) => l.level === w.level)?.label.toLowerCase()}`,
    !w.doneAt && w.repeat && `repeats ${REPEATS.find((r) => r.repeat === w.repeat)?.label.toLowerCase()}`,
    w.doneAt && `done ${formatTime(w.doneAt)}${w.doneBy ? ` by ${w.doneBy}` : ""}`,
    w.deleted && describeDeleted(w.deleted),
  ].filter(Boolean);
  // What was really marked, where that differs from what it was changed to.
  const changed = w.log?.some((l) => l.what === "changed");
  const marked = changed ? w.log?.filter((l) => l.what === "done").at(-1) : undefined;
  if (marked) details.push(`marked done ${formatTime(marked.at)}${marked.by ? ` by ${marked.by}` : ""}`);
  return details.join(" · ");
}

function describeSeen(p: Patient) {
  return seenDays(p).map(({ doneAt, doneBy, log }) => {
    const marked = log?.some((l) => l.doneAt) ? log.filter((l) => l.what === "done").at(-1) : undefined;
    return `${formatTime(doneAt)}${doneBy ? ` by ${doneBy}` : ""}${marked ? ` (marked ${formatTime(marked.at)}${marked.by ? ` by ${marked.by}` : ""})` : ""}`;
  });
}

/** What wasn't done only matters while they're on a ward. */
function describeChecks(p: Patient) {
  return checksOf(p).flatMap(({ label, record: { doneAt, doneBy, level } }) => {
    if (!doneAt) return p.left ? [] : [`${label}: not yet`];
    const what = LEVELS.find((l) => l.level === level)?.label.toLowerCase();
    return [`${label}: ${formatTime(doneAt)}${doneBy ? ` by ${doneBy}` : ""}${what ? ` (${what})` : ""}`];
  });
}

function describeLeft({ left }: Patient) {
  if (!left) return null;
  const { followUp } = left;
  const parts = [`${LEFT_KINDS.find((k) => k.how === left.how)?.label} ${formatDate(left.on)}`];
  if (followUp) {
    parts.push(`${FOLLOW_UPS.find((f) => f.kind === followUp.kind)?.label}${followUp.on ? ` on ${formatDate(followUp.on)}` : ""}`);
    if (followUp.doneAt) parts.push(`done ${formatTime(followUp.doneAt)}${followUp.doneBy ? ` by ${followUp.doneBy}` : ""}`);
  }
  return parts.join(" · ");
}

/** stickers: JPEG bytes by patient id. */
export async function recordsPdf(firm: string, all: Patient[], stickers: Map<string, Buffer>, at: Date): Promise<Buffer> {
  const [regular, bold] = await Promise.all([font("DejaVuSans.ttf"), font("DejaVuSans-Bold.ttf")]);
  const pdf = new PDFDocument({ size: "A4", margin: 45, bufferPages: true, font: regular as unknown as string, info: { Title: `${firm}: patient records`, CreationDate: at } });
  pdf.registerFont("regular", regular).registerFont("bold", bold);
  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    pdf.on("data", (chunk: Buffer) => chunks.push(chunk));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);
  });
  const day = at.toLocaleDateString("en-CA", { timeZone: BACKUP_ZONE });
  const patients = all.filter((p) => !p.deleted);
  const { left, right, bottom } = pdf.page.margins;
  const width = pdf.page.width - left - right;
  const room = (height: number) => {
    if (pdf.y + height > pdf.page.height - bottom) pdf.addPage();
  };
  const line = (text: string, { size = 9, name = "regular", color = "#18181b", indent = 0, gap = 2 } = {}) =>
    pdf.font(name).fontSize(size).fillColor(color).text(text, left + indent, pdf.y, { width: width - indent }).moveDown(gap / size);

  line(firm, { size: 18, name: "bold", gap: 3 });
  line(`Patient records on ${formatTime(at)}. ${patients.length} ${patients.length === 1 ? "patient" : "patients"}.`, { color: "#52525b", gap: 10 });

  const current = patients.filter((p) => !p.left);
  const sections = [
    ...wardsOf(current).map((ward) => ({ title: ward, of: current.filter((p) => p.ward === ward) })),
    ...LEFT_KINDS.map((k) => ({ title: k.label, of: patients.filter((p) => p.left?.how === k.how).sort((a, b) => b.left!.on.localeCompare(a.left!.on)) })),
    { title: "Deleted patients", of: all.filter((p) => p.deleted) },
  ].filter((s) => s.of.length > 0);

  for (const section of sections) {
    room(90);
    line(`${section.title} (${section.of.length})`, { size: 13, name: "bold", color: "#0f766e", gap: 4 });
    for (const p of section.of) {
      room(60);
      line(patientName(p), { size: 11, name: "bold", gap: 1 });
      const birth = describeBirth(p, day);
      line([p.folderNumber && `Folder ${p.folderNumber}`, birth && `born ${birth}`, (p.left || p.deleted) && p.ward, `added ${formatTime(p.createdAt)}`, p.deleted && describeDeleted(p.deleted)].filter(Boolean).join(" · "), { color: "#52525b" });
      const flags = p.left ? [] : flagsOf(p);
      if (flags.length > 0) line(flags.map((f) => f.label).join(" · "), { name: "bold" });
      if (p.description) line(p.description);
      const team = TEAM_LEVELS.flatMap(({ level, label }) => (p.team?.[level] ? [`${label}: ${p.team[level]}`] : []));
      if (team.length > 0) line(team.join(" · "));
      const checks = describeChecks(p);
      if (checks.length > 0) line(checks.join(" · "));
      const seen = describeSeen(p);
      if (seen.length > 0) line(`Seen: ${seen.join(" · ")}`);
      const gone = describeLeft(p);
      if (gone) line(gone);
      if (p.leftNotes) line(`${p.left ? "Notes" : "Notes from an earlier discharge"}: ${p.leftNotes}`);
      if (p.pictures.length > 0) line(`${p.pictures.length} other ${p.pictures.length === 1 ? "picture" : "pictures"} in the app`, { color: "#52525b" });
      const sticker = stickers.get(p.id);
      if (sticker) {
        try {
          // Missing from its types. Opened once, for its size and to draw it.
          const image = (pdf as unknown as { openImage: (src: Buffer) => { width: number; height: number } }).openImage(sticker);
          const scale = Math.min(220 / image.width, 150 / image.height, 1);
          room(image.height * scale + 6);
          const top = pdf.y;
          pdf.image(image as unknown as Buffer, left, top, { width: image.width * scale });
          pdf.y = top + image.height * scale + 6;
        } catch {
          line("The sticker picture couldn't be read.", { color: "#52525b" });
        }
      } else if (p.stickerAt) line("Sticker picture: see the app.", { color: "#52525b" });
      const work = sortWork(p.work);
      for (const [title, items] of [["To do", work.filter((w) => !w.doneAt)], ["Done", work.filter((w) => w.doneAt)], ["Deleted", p.deletedWork]] as const) {
        if (items.length === 0) continue;
        room(30);
        line(title, { name: "bold", gap: 1 });
        for (const w of items) {
          room(26);
          line(`${w.doneAt ? "☑" : "☐"} ${w.text}`, { indent: 8, gap: 0 });
          line(describeWork(w), { size: 8, color: "#52525b", indent: 20, gap: 3 });
        }
      }
      pdf.moveDown(0.8);
    }
  }

  const { start, count } = pdf.bufferedPageRange();
  for (let i = start; i < start + count; i++) {
    pdf.switchToPage(i);
    // Below the margin, where text would otherwise start a new page.
    pdf.page.margins.bottom = 0;
    pdf.font("regular").fontSize(8).fillColor("#71717a").text(`${firm} · confidential · page ${i + 1} of ${count}`, left, pdf.page.height - 30, { width, align: "center", lineBreak: false });
  }
  pdf.end();
  return finished;
}
