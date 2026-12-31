/** Due dates are plain days, "YYYY-MM-DD", in the device's own time zone. */

const pad = (n: number) => String(n).padStart(2, "0");
const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function dayFromNow(days: number) {
  const d = new Date();
  // Midday, so a clock change can't shift the day.
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return toDay(d);
}

export const today = () => dayFromNow(0);

/** The day an ISO time falls on here. */
export const dayOf = (iso: string) => toDay(new Date(iso));

/** The time of day of an ISO time here, "HH:MM". */
export function timeOfDay(iso: string) {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "today 14:05", "yesterday 09:30", "Wed, 24 Dec 16:00" */
export function formatMoment(iso: string) {
  const day = describeDue(dayOf(iso)).label;
  return `${/^(Today|Yesterday)$/.test(day) ? day.toLowerCase() : day} ${timeOfDay(iso)}`;
}

/** "Wed, 24 Dec", with the year if it isn't this year. */
export function formatDay(day: string) {
  return new Date(`${day}T12:00:00`).toLocaleDateString("en-ZA", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(day.slice(0, 4) !== today().slice(0, 4) ? { year: "numeric" } : {}),
  });
}

/** "3 May 1961 (65 years)", as old as they are on `on` (a day too). In months until they're 2. */
export function formatBirth(day: string, on: string) {
  const [[y, m, d], [onY, onM, onD]] = [day, on].map((x) => x.split("-").map(Number));
  const months = Math.max(0, (onY - y) * 12 + onM - m - Number(onD < d));
  const [n, unit] = months < 24 ? [months, "month"] : [Math.floor(months / 12), "year"];
  const date = new Date(`${day}T12:00:00Z`).toLocaleDateString("en-ZA", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
  return `${date} (${n} ${unit}${n === 1 ? "" : "s"})`;
}

/** What the date input gives, if it's a complete, sensible date (typing a year passes through 0002, 0020, …). */
export const validDay = (value: string) => /^2\d{3}-\d{2}-\d{2}$/.test(value);

/** "Today", "Tomorrow", "Wed, 24 Dec", with whether it's late, today or still to come. */
export function describeDue(due: string): { label: string; when: "late" | "today" | "later" } {
  const now = today();
  const when = due < now ? "late" : due === now ? "today" : "later";
  if (when === "today") return { label: "Today", when };
  if (due === dayFromNow(1)) return { label: "Tomorrow", when };
  if (due === dayFromNow(-1)) return { label: "Yesterday", when };
  return { label: formatDay(due), when };
}

/** The time of day something is for, "HH:MM": from, to, or both. */
export type Times = { timeFrom?: string | null; timeTo?: string | null };

/** "14:00–16:00", "from 14:00", "until 16:00", or "" without a time. */
export function formatTimes({ timeFrom, timeTo }: Times) {
  if (timeFrom && timeTo) return timeFrom === timeTo ? timeFrom : `${timeFrom}–${timeTo}`;
  return timeFrom ? `from ${timeFrom}` : timeTo ? `until ${timeTo}` : "";
}

type Dated = Times & { due?: string | null; createdAt: string };
const timeOf = (item: Dated) => item.timeFrom || item.timeTo || "99";

/** Soonest first, in a day those with a time first; without a date last, in the order they were added. */
export const byDue = (a: Dated, b: Dated) =>
  (a.due ?? "9999").localeCompare(b.due ?? "9999") || timeOf(a).localeCompare(timeOf(b)) || a.createdAt.localeCompare(b.createdAt);

/** How often an item comes back once it's ticked off. */
export type Repeat = "1d" | "2d" | "3d" | "1w" | "2w" | "1m";
export const REPEATS: { repeat: Repeat; label: string }[] = [
  { repeat: "1d", label: "Daily" },
  { repeat: "2d", label: "Every 2nd day" },
  { repeat: "3d", label: "Every 3rd day" },
  { repeat: "1w", label: "Weekly" },
  { repeat: "2w", label: "Every 2 weeks" },
  { repeat: "1m", label: "Monthly" },
];

/** An item's due date, how often it repeats and, in Life Admin, its time. */
export type Plan = Times & { due: string | null; repeat: Repeat | null };

/** Something that repeats or has a time has to be due on a day: today, if none was chosen. */
export const cleanPlan = (plan: Plan): Plan => ({ ...plan, due: plan.due ?? (plan.repeat || plan.timeFrom || plan.timeTo ? today() : null) });

function addRepeat(day: string, repeat: Repeat) {
  const d = new Date(`${day}T12:00:00`);
  const count = Number(repeat[0]);
  if (repeat[1] === "m") {
    const date = d.getDate();
    d.setMonth(d.getMonth() + count);
    // The 31st of a shorter month: its last day.
    if (d.getDate() !== date) d.setDate(0);
  } else {
    d.setDate(d.getDate() + count * (repeat[1] === "w" ? 7 : 1));
  }
  return toDay(d);
}

/** When it's due again after being ticked off now: the next turn after today, so missed days don't pile up. */
export function nextDue(due: string | null | undefined, repeat: Repeat) {
  let next = addRepeat(due ?? today(), repeat);
  while (next <= today()) next = addRepeat(next, repeat);
  return next;
}

export const tomorrow = () => dayFromNow(1);
export const yesterday = () => dayFromNow(-1);

/**
 * Whether something still to do is for today or tomorrow. Today also has what's overdue and what has
 * no date, so nothing is missed. Tomorrow also has what's due by today but repeats tomorrow.
 */
export function isFor(day: "today" | "tomorrow", { due, repeat }: { due?: string | null; repeat?: Repeat | null }) {
  if (day === "today") return !due || due <= today();
  return due === tomorrow() || (!!due && due <= today() && !!repeat && nextDue(due, repeat) === tomorrow());
}

/**
 * The id of an item's next turn. It follows from the first one's id and the day, so two people
 * ticking the same item off at once make one next item, not two.
 */
export const nextId = (id: string, due: string) => `${id.split("~")[0]}~${due}`;
