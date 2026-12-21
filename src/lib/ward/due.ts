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

/** What the date input gives, if it's a complete, sensible date (typing a year passes through 0002, 0020, …). */
export const validDay = (value: string) => /^2\d{3}-\d{2}-\d{2}$/.test(value);

/** "Today", "Tomorrow", "Wed, 24 Dec", with whether it's late, today or still to come. */
export function describeDue(due: string): { label: string; when: "late" | "today" | "later" } {
  const today = dayFromNow(0);
  const when = due < today ? "late" : due === today ? "today" : "later";
  if (when === "today") return { label: "Today", when };
  if (due === dayFromNow(1)) return { label: "Tomorrow", when };
  if (due === dayFromNow(-1)) return { label: "Yesterday", when };
  const otherYear = due.slice(0, 4) !== today.slice(0, 4);
  const label = new Date(`${due}T12:00:00`).toLocaleDateString("en-ZA", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(otherYear ? { year: "numeric" } : {}),
  });
  return { label, when };
}

/** Soonest first; without a date last, in the order they were added. */
export const byDue = (a: { due?: string | null; createdAt: string }, b: { due?: string | null; createdAt: string }) =>
  (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.createdAt.localeCompare(b.createdAt);
