import type { Patient } from "../types";
import type { ScannedPatient } from "./readPatients";

/** Finds scanned patients who are already in the system, on any list you can see. Tested in already.test.mjs. */

/** Someone in the system, with the name of the list they're on (null: the one you're adding to). */
export type Known = { patient: Pick<Patient, "firstName" | "surname" | "folderNumber" | "birthDate" | "ward" | "left" | "deleted">; listName: string | null };
/** sure: it's the same person; otherwise they may be. why: what's the same, or nearly. */
export type Match = Known & { sure: boolean; why: string };

const plain = (text: string) => text.normalize("NFD").toLowerCase().replace(/[^\p{L}\d]/gu, "");

/** Whether they differ in one character, or have two next to each other swapped: easily misread or mistyped. */
function nearly(a: string, b: string) {
  if (a.length !== b.length || a.length < 5) return false;
  const off = [...a].flatMap((c, i) => (c === b[i] ? [] : [i]));
  return off.length === 1 || (off.length === 2 && off[1] === off[0] + 1 && a[off[0]] === b[off[1]] && a[off[1]] === b[off[0]]);
}

/** One name may have more first names than the other ("Thandeka", "Thandeka Grace"). */
const sameFirst = (a: string, b: string) => !!plain(a) && !!plain(b) && (plain(a).startsWith(plain(b)) || plain(b).startsWith(plain(a)));

function compare(scanned: Pick<ScannedPatient, "firstName" | "surname" | "folderNumber" | "birthDate">, { patient }: Known): Pick<Match, "sure" | "why"> | null {
  const [folder, known] = [plain(scanned.folderNumber), plain(patient.folderNumber)];
  const surname = !!plain(scanned.surname) && plain(scanned.surname) === plain(patient.surname);
  const name = surname && sameFirst(scanned.firstName, patient.firstName);
  const born = !!scanned.birthDate && scanned.birthDate === patient.birthDate;
  const otherBirth = !!scanned.birthDate && !!patient.birthDate && !born;
  if (folder && folder === known) return { sure: true, why: "same folder number" };
  if (name && born) return { sure: true, why: folder && known ? "same name and birthdate, other folder number" : "same name and birthdate" };
  if (nearly(folder, known) && (surname || born)) return { sure: false, why: `folder number nearly the same: ${patient.folderNumber}` };
  if (name && !otherBirth) return { sure: false, why: "same name" };
  return null;
}

/** The best match: a sure one first, then on this list, on a ward, and not deleted. */
export function findAlready(scanned: Parameters<typeof compare>[0], known: Known[]): Match | null {
  const rank = (m: Match) => Number(!m.sure) * 8 + Number(!!m.patient.deleted) * 4 + Number(m.listName !== null) * 2 + Number(!!m.patient.left);
  return known.flatMap((k) => { const found = compare(scanned, k); return found ? [{ ...k, ...found }] : []; }).sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

/** Ticked from the start: who's new, who only may be here already, and who was deleted. */
export const addFromStart = (match: Match | null) => !match?.sure || !!match.patient.deleted;
