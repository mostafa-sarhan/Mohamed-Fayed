/**
 * Dates as the dashboard writes them, in whichever language it is being read
 * in.
 *
 * The locale arrives as an argument rather than being read from a hook,
 * because two of these are called inside `.map` over a table of rows and one
 * is called from a plain function; `localeOf` in ../../i18n/lang already
 * answers the only question that matters here, which is that Arabic asks for
 * Western digits explicitly.
 *
 * The server sends ISO strings in UTC and the browser does the conversion, so
 * a device last seen at 22:40 in Cairo says 22:40 in Cairo.
 */
import type { AdminDictionary } from "../../i18n/types";

/** The wording, in whichever language the page is being read in. */
type TimeWords = AdminDictionary["admin"]["time"];

/**
 * Day before month, with the month named: "21 Dec 2026", "21 ديسمبر 2026".
 *
 * Assembled from the parts rather than taken whole from `toLocaleDateString`,
 * because the two halves of this answer come from different places. The order
 * is the design's and does not change; the month's *name* is the language's,
 * so an Arabic page says "ديسمبر" rather than an English month in an Arabic
 * line. Taking the whole string would hand the order over too.
 */
function parts(when: Date, locale: string, withYear: boolean): string {
  const formatter = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  });

  const found = new Map(formatter.formatToParts(when).map((part) => [part.type, part.value]));
  const day = found.get("day") ?? "";
  const month = found.get("month") ?? "";
  const year = found.get("year");

  return [day, month, ...(year === undefined ? [] : [year])].join(" ");
}

/** "21 Dec 2026". */
export function formatDay(iso: string | null, locale: string): string | null {
  if (!iso) return null;

  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return null;

  return parts(when, locale, true);
}

/** "21 Dec", for the inside of a longer line where the year is noise. */
export function formatShortDay(iso: string, locale: string): string | null {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return null;

  return parts(when, locale, false);
}

/* -- a plain calendar date ------------------------------------------------ */

/**
 * The Overview page is given days, not instants: "2026-12-24" is the Cairo
 * calendar date the server counted that day's sales under, and it must read
 * as the 24th wherever the browser happens to be. So these parse it as UTC
 * midnight and format it in UTC — any other zone would move it a day in one
 * direction or the other for half the world.
 */
function atNoonUtc(day: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (match === null) return null;

  const [, year, month, date] = match;
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(date), 12));
}

/** "Thursday, 24 December", "الخميس، 24 ديسمبر". */
export function formatLongDay(day: string, locale: string): string {
  const when = atNoonUtc(day);
  if (when === null) return "";

  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(when);
}

/** "24 December", for the label on one block of the month. */
export function formatDayAndMonth(day: string, locale: string): string {
  const when = atNoonUtc(day);
  if (when === null) return "";

  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(when);
}

/** "24": the number under a block, in the page's own digits. */
export function dayOfMonth(day: string, locale: string): string {
  const when = atNoonUtc(day);
  if (when === null) return "";

  return new Intl.DateTimeFormat(locale, { day: "numeric", timeZone: "UTC" }).format(when);
}

/** "December", for the strip's heading and the sentence above it. */
export function monthName(day: string, locale: string): string {
  const when = atNoonUtc(day);
  if (when === null) return "";

  return new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(when);
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const A_MONTH_IN_DAYS = 30;

/**
 * "now", "2 hours ago", "3 days ago", and past a month the day itself.
 *
 * Rounded down and written out rather than exact, because the question it
 * answers is "is this one of mine, and is it still in use" — and "2 hours
 * ago" answers that better than a timestamp does. Past a month it stops being
 * a useful count and becomes a date.
 *
 * Bare on purpose: the students table has "Last active" over the column and
 * wants exactly this, while the device lists wrap it in `words.active`.
 */
export function formatLastSeen(iso: string, locale: string, words: TimeWords): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return words.recently;

  const ago = Date.now() - when.getTime();

  if (ago < 2 * MINUTE) return words.now;
  if (ago < HOUR) return words.minutesAgo(Math.floor(ago / MINUTE));
  if (ago < DAY) return words.hoursAgo(Math.floor(ago / HOUR));

  const days = Math.floor(ago / DAY);
  if (days < A_MONTH_IN_DAYS) return words.daysAgo(days);

  return formatShortDay(iso, locale) ?? words.recently;
}

/**
 * "Today, 18:42", "19 Dec, 21:15".
 *
 * For the activity table, where "16 days ago" is the wrong answer: what the
 * owner is reading that table for is the shape of the attempts — four in one
 * evening, or four over a month — and that only shows in clock times.
 */
export function formatMoment(iso: string, locale: string, words: TimeWords): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "";

  const clock = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(when);

  const now = new Date();
  const sameDay =
    when.getFullYear() === now.getFullYear() &&
    when.getMonth() === now.getMonth() &&
    when.getDate() === now.getDate();

  return `${sameDay ? words.today : parts(when, locale, false)}, ${clock}`;
}
