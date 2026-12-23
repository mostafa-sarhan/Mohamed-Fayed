/**
 * "2 hours ago", "yesterday", "just now" — in the reader's language.
 *
 * Built on Intl.RelativeTimeFormat rather than a date library: the browser
 * already has the wording in both languages, including "yesterday" instead of
 * "1 day ago" and "إمبارح" instead of "من يوم واحد", and it is one less
 * dependency on a page that anyone can reach signed out.
 *
 * The locale is passed in rather than left to the browser. Left to default,
 * the wording would follow whatever the device is set to, so an Arabic page
 * on an English phone would say "2 hours ago" under an Arabic heading.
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

/**
 * "just now", which Intl has no unit for.
 *
 * Deliberately not in the dictionaries: it belongs with the rest of the
 * wording this function produces, all of which comes from Intl, and splitting
 * one phrase of it out into src/i18n would leave two places to look.
 */
const JUST_NOW: Record<string, string> = {
  ar: "دلوقتي",
  en: "just now",
};

function justNow(locale: string): string {
  return JUST_NOW[locale.slice(0, 2)] ?? JUST_NOW["en"] ?? "just now";
}

export function relativeTime(value: Date | string, locale: string, now: Date = new Date()): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";

  const elapsed = date.getTime() - now.getTime();
  if (Math.abs(elapsed) < JUST_NOW_MS) return justNow(locale);

  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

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

/** "21 December 2026" / "21 ديسمبر 2026" — for the date a cooldown lifts. */
export function longDate(value: Date | string, locale: string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

/** "4,000" — a plain amount, in Western digits in both languages. */
export function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(value);
}
