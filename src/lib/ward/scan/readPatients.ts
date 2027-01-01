/**
 * Sorts the words read from a photo of a patient list, or of a sheet of stickers, into patients, by where
 * they are: under which heading, or after which word on a sticker. It never fills anything in itself, and marks what
 * to check. Plain code, with tests in readPatients.test.mjs (npm test).
 */

/** Where something is on the photo, in pixels. */
export type Area = { left: number; top: number; right: number; bottom: number };
/** `sure`: how certain the reader is of its least certain letter, from 0 to 1. */
export type Word = Area & { text: string; sure?: number };
export type Kind = "list" | "stickers";

export const FIELDS = ["surname", "firstName", "folderNumber", "birthDate", "ward"] as const;
export type Field = (typeof FIELDS)[number];
type Details = Record<Field, string>;

/** birthDate is YYYY-MM-DD; "" is nothing found. `doubts`: why to look at a field again. `area`: where on the photo they are, with how much their line goes down per pixel to the right. */
export type ScannedPatient = Details & { doubts: Partial<Record<Field, string>>; area: Area & { slope: number } };

// ---------- Lines ----------

/** Words next to each other, left to right. */
type Line = Word[];

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const middle = (w: Area) => (w.top + w.bottom) / 2;
const size = (w: Area) => w.bottom - w.top;
const height = (line: Line) => median(line.map(size));
const textOf = (line: Line) => line.map((w) => w.text).join(" ");
const last = <T>(items: T[]) => items[items.length - 1];
const around = (areas: Area[]): Area => ({
  left: Math.min(...areas.map((a) => a.left)),
  top: Math.min(...areas.map((a) => a.top)),
  right: Math.max(...areas.map((a) => a.right)),
  bottom: Math.max(...areas.map((a) => a.bottom)),
});

/** Cut wherever there's a gap wider than this many times the height of the text. */
function cutAtGaps(line: Line, gap: number): Line[] {
  const parts: Line[] = [[line[0]]];
  for (let i = 1; i < line.length; i++) {
    if (line[i].left - line[i - 1].right > height(line) * gap) parts.push([line[i]]);
    else last(parts).push(line[i]);
  }
  return parts;
}

/**
 * How much lines go down (or up, if negative) per pixel to the right, at a height on the page. A photo is rarely quite
 * straight, and when it's taken from the side the lines at the bottom lean differently from those at the top.
 */
function slopeOf(words: Word[]): (y: number) => number {
  const bin = Math.max(1, median(words.map(size)) / 3);
  const page = Math.max(1, ...words.map((w) => w.bottom));
  const at = (top: number, more: number) => (y: number) => top + (more * y) / page;
  // The best slope puts words of the same line at the same height, so in the same bin.
  const score = (slope: (y: number) => number) => {
    const bins = new Map<number, number>();
    for (const w of words) {
      const key = Math.trunc((middle(w) - slope(middle(w)) * w.left) / bin);
      bins.set(key, (bins.get(key) ?? 0) + 1);
    }
    return [...bins.values()].reduce((n, count) => n + count * count, 0);
  };
  let found = at(0, 0);
  let best = score(found);
  const look = (top: number, more: number) => {
    const slope = at(top, more);
    const s = score(slope);
    if (s <= best) return false;
    [found, best] = [slope, s];
    return true;
  };
  // From straight to more and more tilted, so that of equally good ones it's the straightest.
  const outwards = (n: number, step: number) => Array.from({ length: n * 2 }, (_, i) => (i % 2 ? -1 : 1) * (Math.floor(i / 2) + 1) * step);
  let even = 0;
  for (const top of outwards(36, 0.005)) if (look(top, 0)) even = top;
  for (const off of [0, ...outwards(8, 0.01)]) for (const more of outwards(8, 0.01)) look(even + off, more);
  return found;
}

/** The height a line should be at, this far to the right. */
function expected(line: Line, x: number, slope: number): number {
  const end = last(line);
  // The line's own slope, once it's long enough to tell.
  const far = line.findLast((w) => end.left - w.left > size(end) * 12);
  const own = far ? Math.min(slope + 0.04, Math.max(slope - 0.04, (middle(end) - middle(far)) / (end.left - far.left))) : slope;
  return middle(end) + own * (x - end.left);
}

/** The height of the line there: of its nearest word. */
const heightAt = (line: Line, x: number) => middle(line.reduce((a, b) => (Math.abs(b.left - x) < Math.abs(a.left - x) ? b : a)));

/** The words as lines across the page, top to bottom. Each word joins the line whose end is at its height. */
function linesOf(words: Word[]): Line[] {
  if (words.length === 0) return [];
  const slope = slopeOf(words);
  const lines: Line[] = [];
  for (const word of [...words].sort((a, b) => a.left - b.left)) {
    let best: Line | null = null;
    let off = Infinity;
    for (const line of lines) {
      const end = last(line);
      if (word.left <= end.left + size(end) * 0.2) continue;
      const d = Math.abs(middle(word) - expected(line, word.left, slope(middle(end))));
      if (d < off) [best, off] = [line, d];
    }
    if (best && off < Math.min(size(word), size(last(best))) * 0.6) best.push(word);
    else lines.push([word]);
  }
  const start = (line: Line) => middle(line[0]) - slope(middle(line[0])) * line[0].left;
  return lines.sort((a, b) => start(a) - start(b));
}

// ---------- What was read, tidied ----------

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** The first date in the text, as YYYY-MM-DD; the day comes before the month, as is usual here. Two-digit years are left out. */
export function dateIn(text: string): string | null {
  const yearFirst = /(?<!\d)(\d{4})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})(?!\d)/.exec(text);
  const dayFirst = /(?<!\d)(\d{1,2})\s*[-/. ]\s*(\d{1,2}|[A-Za-z]{3,9})\s*[-/. ]\s*(\d{4})(?!\d)/.exec(text);
  const [year, month, day] = yearFirst ? yearFirst.slice(1) : dayFirst ? dayFirst.slice(1).reverse() : [];
  if (!year) return null;
  const m = /^\d/.test(month) ? Number(month) : MONTHS.indexOf(month.slice(0, 3).toLowerCase()) + 1;
  const date = new Date(Date.UTC(Number(year), m - 1, Number(day)));
  const iso = `${year}-${String(m).padStart(2, "0")}-${day.padStart(2, "0")}`;
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

const SMALL = new Set(["van", "der", "den", "de", "du", "la", "le", "von", "ter", "bin", "ibn"]);

/** "VAN DER MERWE" as "Van der Merwe". Names that aren't all capitals stay as they are. */
export function tidyName(text: string): string {
  const clean = text
    .replace(/’/g, "'")
    .replace(/^[\s,.:|;-]+|[\s,.:|;-]+$/g, "")
    .replace(/\s+/g, " ")
    // A small l among capitals is an I.
    .replace(/[\p{L}'-]+/gu, (word) => (/^[^a-km-z]{3,}$/.test(word) && /[A-Z]{2}/.test(word) ? word.replace(/l/g, "I") : word));
  // "NomVula": a capital that looks like its small letter. Not in names such as McKay or DeVos.
  if (/\p{Ll}/u.test(clean)) return clean.replace(/(?<=\p{Ll}{2})[CKOPSUVWXZ]/gu, (c, at: number) => (/(^|[\s'-])(Mac|Fitz|Van)$/.test(clean.slice(0, at)) ? c : c.toLowerCase()));
  return clean
    .toLowerCase()
    .split(" ")
    .map((word, i) => (i > 0 && SMALL.has(word) ? word : word.replace(/(^|[-'])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase())))
    .join(" ");
}

const LOOKALIKES: Record<string, string> = { O: "0", o: "0", Q: "0", D: "0", I: "1", l: "1", "|": "1", S: "5", s: "5", B: "8", Z: "2", z: "2" };

/** A folder number without spaces; `changed` if letters that look like digits were made into them. */
export function tidyFolder(text: string): { folder: string; changed: boolean } {
  const joined = text.replace(/[\s:]/g, "").replace(/^[.,|-]+|[.,|-]+$/g, "");
  if (joined.replace(/\D/g, "").length < joined.length * 0.6) return { folder: joined, changed: false };
  // A letter at the start can belong there ("A123456").
  const folder = [...joined].map((c, i) => (i === 0 && /\p{L}/u.test(c) ? c : (LOOKALIKES[c] ?? c))).join("");
  return { folder, changed: folder !== joined };
}

/** Splits "SURNAME, First names", or "SURNAME First names" when only the surname is in capitals. Null if it can't tell. */
export function splitName(text: string): [surname: string, firstName: string] | null {
  const clean = text.replace(/^[\s:|]+|[\s:|]+$/g, "");
  const comma = /^([^,]+),\s*(.*)$/.exec(clean);
  if (comma) return [comma[1], comma[2]];
  const words = clean.split(/\s+/);
  const end = words.findIndex((w) => w.length < 2 || /\p{Ll}/u.test(w));
  return end > 0 ? [words.slice(0, end).join(" "), words.slice(end).join(" ")] : null;
}

/** Below this, one of its letters is more or less a guess. */
const UNSURE = 0.5;

type Raw = Partial<Details>;
type Doubts = ScannedPatient["doubts"];

function setName(raw: Raw, doubts: Doubts, text: string) {
  const split = splitName(text);
  if (split) {
    [raw.surname, raw.firstName] = split;
  } else if (text.trim()) {
    doubts.surname = "Can't tell which is the surname";
    const words = text.trim().split(/\s+/);
    raw.surname = words.pop();
    raw.firstName = words.join(" ");
  }
}

function checked(raw: Raw, doubts: Doubts, words: Word[], slope = 0): ScannedPatient {
  const { folder, changed } = tidyFolder(raw.folderNumber ?? "");
  const details: Details = {
    surname: tidyName(raw.surname ?? ""),
    firstName: tidyName(raw.firstName ?? ""),
    folderNumber: folder,
    birthDate: dateIn(raw.birthDate ?? "") ?? "",
    ward: (raw.ward ?? "").replace(/^[\s:|,.]+|[\s:|,.]+$/g, ""),
  };
  const found: Doubts = { ...doubts };
  if (changed) found.folderNumber ??= "Letters read as digits";
  if (details.birthDate) {
    const year = Number(details.birthDate.slice(0, 4));
    if (details.birthDate > new Date().toISOString().slice(0, 10) || year < new Date().getFullYear() - 115) found.birthDate ??= "Unlikely date";
  } else if (raw.birthDate?.trim()) {
    found.birthDate ??= `Not a date: ${raw.birthDate.trim()}`;
  }
  for (const field of ["surname", "firstName"] as const) if (/\d/.test(details[field])) found[field] ??= "Has a digit in it";
  for (const field of FIELDS) if (!details[field]) found[field] ??= "Not found";
  for (const { text, sure } of words) {
    if (sure === undefined || sure >= UNSURE) continue;
    const field = FIELDS.find((f) => raw[f]?.split(/\s+/).includes(text.replace(/,$/, "")));
    if (field) found[field] ??= "Hard to read";
  }
  return { ...details, doubts: found, area: { ...around(words), slope } };
}

/** Marks what only shows in the whole list: a folder number of another length than most, or twice, or a ward without a number when most have one. */
function checkedTogether(patients: ScannedPatient[]): ScannedPatient[] {
  const folders = patients.map((p) => p.folderNumber).filter(Boolean);
  const usual = median(folders.map((f) => f.length));
  const most = folders.filter((f) => f.length === usual).length * 2 > folders.length;
  const numbered = patients.filter((p) => /\d/.test(p.ward)).length * 2 > patients.length;
  return patients.map((p) => {
    const doubts = { ...p.doubts };
    if (p.folderNumber && folders.filter((f) => f === p.folderNumber).length > 1) doubts.folderNumber ??= "On the photo twice";
    else if (p.folderNumber && most && p.folderNumber.length !== usual) doubts.folderNumber ??= `Most have ${usual} characters`;
    if (numbered && !/\d/.test(p.ward)) doubts.ward ??= "Most have a number";
    return { ...p, doubts };
  });
}

// ---------- Lists ----------

type Column = Field | "fullName" | null;

/** The usual headings. One with a letter or two misread ("Surnanme") is recognised too. */
const HEADINGS: [Column, string[]][] = [
  ["surname", ["surname", "last name", "family name"]],
  ["firstName", ["first name", "first names", "firstname", "name(s)", "given name", "given names", "forename", "forenames", "initials"]],
  ["folderNumber", ["folder", "folder no", "folder number", "hospital no", "hospital number", "hosp no", "mrn", "file no", "file number", "patient no", "patient number", "patient id"]],
  ["birthDate", ["dob", "d.o.b", "date of birth", "birth date", "birthdate"]],
  ["ward", ["ward", "ward name", "unit"]],
  ["fullName", ["patient", "patient name", "name", "names", "full name"]],
];

/** How many letters to add, drop or change to get from one to the other. */
function lettersOff(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j++) next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + (a[i] === b[j] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}

function columnOf(heading: string): Column {
  const clean = heading.toLowerCase().replace(/^[\s:.#]+|[\s:.#]+$/g, "");
  let best: Column = null;
  let off = Infinity;
  for (const [column, names] of HEADINGS) {
    for (const name of names) {
      const d = lettersOff(clean, name);
      // Short ones have to be right: "bed" isn't "dob".
      if (d < off && d <= (name.length < 6 ? 0 : name.length < 8 ? 1 : 2)) [best, off] = [column, d];
    }
  }
  return best;
}

/** The line with the most headings we know, if it has at least two. */
function headingsOf(lines: Line[]): { at: number; cells: Line[] } | null {
  let best: { at: number; cells: Line[] } | null = null;
  let most = 1;
  lines.forEach((line, at) => {
    const cells = cutAtGaps(line, 0.9);
    const known = new Set(cells.map((c) => columnOf(textOf(c))).filter(Boolean)).size;
    if (known > most) [best, most] = [{ at, cells }, known];
  });
  return best;
}

const WARD_TITLE = /\b(?:ward|unit)\s*[:-]?\s*([A-Za-z]{0,3}\s?\d{1,3}[A-Za-z]?)\b/i;
const digits = (text: string) => text.replace(/\D/g, "").length;

function readList(lines: Line[]): ScannedPatient[] {
  const headings = headingsOf(lines);
  if (!headings) return [];
  const columns = headings.cells.map((c) => columnOf(textOf(c)));
  const ward = lines.slice(0, headings.at).map((l) => WARD_TITLE.exec(textOf(l))?.[1]).find(Boolean) ?? "";
  // Where each column starts. It's followed down the page, as columns lean when a photo is taken from the side.
  const starts = headings.cells.map((c) => c[0].left);

  /** The line's words by column. */
  const cellsOf = (line: Line): Line[] => {
    const cells: Line[] = columns.map(() => []);
    const tall = height(line);
    let at = -1;
    let end = -Infinity;
    for (const word of line) {
      const nearest = (from: number) => starts.reduce((best, start, i) => (i >= from && (best < from || Math.abs(word.left - start) < Math.abs(word.left - starts[best])) ? i : best), -1);
      const next = nearest(at + 1);
      if (next >= 0 && Math.abs(word.left - starts[next]) < tall * 1.1) at = next;
      // After a gap it's the column that starts nearest, which can still be the same one.
      else if (at < 0 || word.left - end > tall * 1.1) at = nearest(Math.max(at, 0));
      if (cells[at].length === 0) starts[at] = word.left;
      cells[at].push(word);
      end = word.right;
    }
    return cells;
  };

  const below = lines.slice(headings.at + 1);
  const rows: { line: Line; cells: Line[]; more: Set<number> }[] = [];
  const loose: { line: Line; cells: Line[] }[] = [];
  for (const line of below) {
    const row = { line, cells: cellsOf(line) };
    // A patient's line has a long enough number: the folder number or the birthdate.
    if (line.some((w) => digits(w.text) >= 5)) rows.push({ ...row, more: new Set() });
    else loose.push(row);
  }
  // A long name can run over to a line of its own.
  for (const { line, cells } of loose) {
    const near = rows
      .map((row) => ({ row, off: Math.abs(middle(line[0]) - heightAt(row.line, line[0].left)) }))
      .filter(({ off }) => off < height(line) * 1.7)
      .sort((a, b) => a.off - b.off)[0]?.row;
    if (!near) continue;
    cells.forEach((words, i) => {
      if (words.length === 0) return;
      const above = near.cells[i].length > 0 && middle(words[0]) < middle(near.cells[i][0]);
      near.cells[i] = above ? [...words, ...near.cells[i]] : [...near.cells[i], ...words];
      near.more.add(i);
    });
  }

  return rows.map(({ line, cells, more }) => {
    const raw: Raw = {};
    const doubts: Doubts = {};
    columns.forEach((column, i) => {
      if (!column) return;
      const text = textOf(cells[i]);
      if (column === "fullName") setName(raw, doubts, text);
      else raw[column] = text;
      if (more.has(i)) for (const field of column === "fullName" ? (["surname", "firstName"] as const) : [column]) doubts[field] ??= "Runs over more than one line";
    });
    raw.ward ||= ward;
    // Its heading may not have been read: then it's the only long number on the line.
    const numbers = line.filter((w) => /^[A-Za-z]{0,3}\d{6,}$/.test(w.text));
    if (!raw.folderNumber && !columns.includes("folderNumber") && numbers.length === 1) {
      raw.folderNumber = numbers[0].text;
      doubts.folderNumber = "No heading above it";
      for (const field of ["surname", "firstName", "ward"] as const) raw[field] = raw[field]?.replace(numbers[0].text, "").trim();
    }
    const end = last(line);
    return checked(raw, doubts, [...new Set([...line, ...cells.flat()])], line.length > 1 ? (middle(end) - middle(line[0])) / (end.left - line[0].left) : 0);
  });
}

// ---------- Stickers ----------

/** Each sticker's lines: pieces of text close together. Top to bottom, then left to right. */
function stickersOf(words: Word[]): Line[][] {
  const pieces = linesOf(words)
    .flatMap((line) => cutAtGaps(line, 2.2))
    .map((line) => ({ line, tall: height(line), ...around(line) }));
  const group = pieces.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i])));
  pieces.forEach((a, i) =>
    pieces.slice(0, i).forEach((b, j) => {
      const tall = Math.min(a.tall, b.tall);
      const apart = Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom);
      const beside = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      if (apart < tall * 1.5 && beside > tall) group[root(i)] = root(j);
    }),
  );
  const stickers = [...Map.groupBy(pieces, (_, i) => root(i)).values()].filter((s) => s.length > 1).map((s) => s.sort((a, b) => a.top - b.top));
  const tall = median(stickers.map((s) => around(s).bottom - s[0].top));
  const rows: (typeof stickers)[] = [];
  for (const s of stickers.sort((a, b) => a[0].top - b[0].top)) {
    if (rows.length > 0 && s[0].top - last(rows)[0][0].top < tall * 0.6) last(rows).push(s);
    else rows.push([s]);
  }
  return rows.flatMap((row) => row.sort((a, b) => a[0].left - b[0].left).map((s) => s.map((piece) => piece.line)));
}

const LABEL =
  /(surname|first names?|names?|patient|folder(?: ?(?:no|number))?|hosp(?:ital)?(?: ?(?:no|number))?|mrn|dob|date of birth|ward|sex|gender|age|tel|cell|phone|id(?: ?(?:no|number))?|address|doctor|dr)\s*[:.]+\s*/gi;

function readSticker(lines: Line[]): ScannedPatient | null {
  const raw: Raw = {};
  const doubts: Doubts = {};
  const loose: string[] = [];
  for (const line of lines) {
    const text = textOf(line);
    const labels = [...text.matchAll(LABEL)];
    const before = text.slice(0, labels[0]?.index).trim();
    if (before) loose.push(before);
    labels.forEach((label, i) => {
      const value = text.slice(label.index + label[0].length, labels[i + 1]?.index).trim();
      const column = /^hosp/i.test(label[1]) ? "folderNumber" : columnOf(label[1]);
      if (column === "fullName" && raw.surname) raw.firstName ??= value;
      else if (column === "fullName") setName(raw, doubts, value);
      else if (column) raw[column] ??= value;
    });
  }
  if (!raw.surname) {
    const name = loose.find((t) => t.replace(/[^\p{L}]/gu, "").length > 3 && !/\d/.test(t));
    if (name) setName(raw, doubts, name);
  }
  // A sticker has at least a number or a date on it, otherwise it's some other text.
  if (!raw.folderNumber && !raw.birthDate) return null;
  return checked(raw, doubts, lines.flat());
}

export function readPatients(words: Word[], kind: Kind): ScannedPatient[] {
  const patients = kind === "list" ? readList(linesOf(words)) : stickersOf(words).flatMap((s) => readSticker(s) ?? []);
  return checkedTogether(patients);
}
