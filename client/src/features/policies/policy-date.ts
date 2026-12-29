import { localeOf, type Lang } from "../../i18n/lang";

/**
 * When the three policies were last changed.
 *
 * One value, and the only one: all three pages print the same line, both
 * languages read it from here, and the terms promise that this is the date
 * that moves when the words do. Keeping a date in each dictionary would mean
 * four places to edit and two of them in a language the editor may not read.
 *
 * ISO, so it is unambiguous in the file and formatted for the reader on the
 * way out. Parsed as UTC noon rather than midnight: a date-only string is
 * midnight UTC, and formatting that in a timezone behind UTC prints the day
 * before.
 */
export const POLICIES_UPDATED = "2026-12-24";

/** "24 ديسمبر 2026" / "24 December 2026". Latin digits in both — see localeOf. */
export function updatedOn(lang: Lang): string {
  const [year, month, day] = POLICIES_UPDATED.split("-").map(Number);
  const when = new Date(Date.UTC(year ?? 2026, (month ?? 1) - 1, day ?? 1, 12));

  return new Intl.DateTimeFormat(localeOf(lang), {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(when);
}
