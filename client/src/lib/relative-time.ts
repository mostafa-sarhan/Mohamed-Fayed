/**
 * "2 hours ago", "yesterday", "just now".
 *
 * Built on Intl.RelativeTimeFormat rather than a date library: the browser
 * already has the wording, including "yesterday" instead of "1 day ago", and
 * it is one less dependency on a page that anyone can reach signed out.
 */

const DIVISIONS: { amount: number; unit: Intl.RelativeTimeFormatUnit }[] = [
  { amount: 60, unit: "second" },
  { amount: 60, unit: "minute" },
  { amount: 24, unit: "hour" },
  { amount: 7, unit: "day" },
  { amount: 4.34524, unit: "week" },
  { amount: 12, unit: "month" },
  { amount: Number.POSITIVE_INFINITY, unit: "year" },
];

/** Under this, "just now" reads better than "0 seconds ago". */
const JUST_NOW_MS = 45 * 1000;

export function relativeTime(value: Date | string, now: Date = new Date()): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";

  const elapsed = date.getTime() - now.getTime();
  if (Math.abs(elapsed) < JUST_NOW_MS) return "just now";

  const format = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

  let amount = elapsed / 1000;
  for (const division of DIVISIONS) {
    if (Math.abs(amount) < division.amount) {
      return format.format(Math.round(amount), division.unit);
    }
    amount /= division.amount;
  }

  // Unreachable: the last division is infinite.
  return format.format(Math.round(amount), "year");
}

/** "21 December 2026" — for the date a cooldown lifts. */
export function longDate(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}
