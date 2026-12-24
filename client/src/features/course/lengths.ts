/**
 * Saying how long something is, in words the page already owns.
 *
 * Two shapes, and they are not the same question. A lesson is a clock —
 * "8:20" — because that is what a player shows and what somebody comparing
 * three lessons wants. A course is a sentence — "6 h 44 min" — because
 * "404:00" means nothing to anybody.
 *
 * Both take the locale, so Arabic gets Arabic digits if that is what the
 * browser does with them, and both refuse to guess: a lesson with no known
 * length prints nothing at all rather than "0:00".
 */
import { formatNumber } from "../../lib/relative-time";

/** "8:20". Null for a lesson whose length nobody measured. */
export function clock(seconds: number | null, locale: string): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return null;

  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;

  /*
   * The minutes are localised and the seconds are not padded through Intl.
   *
   * `padStart` on a localised string would count code points in whatever
   * digits the locale uses, which is right, but `Intl` has already decided
   * the digit shapes — so the pad character has to be the locale's zero and
   * not an ASCII one, or "8:05" comes out with a Latin 0 in an Arabic page.
   */
  const zero = formatNumber(0, locale);
  const tail = formatNumber(rest, locale);
  return `${formatNumber(minutes, locale)}:${rest < 10 ? zero + tail : tail}`;
}

/**
 * "6 h 44 min", or "44 min" for a course shorter than an hour.
 *
 * The caller supplies the wording, because the two languages put the units
 * in different places and this function has no business knowing either.
 */
export function spoken(
  seconds: number | null,
  locale: string,
  words: {
    hoursAndMinutes: (
      hours: number,
      hoursText: string,
      minutes: number,
      minutesText: string,
    ) => string;
    hours: (hours: number, hoursText: string) => string;
    minutes: (minutes: number, minutesText: string) => string;
  },
): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return null;

  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  /*
   * The count as well as the figure, because Arabic does not pluralise the
   * way English does: it has a form for one, a form for two, a form for
   * three to ten and another from eleven up. A dictionary handed only
   * "5" cannot choose between them, which is how "5 درس" gets onto a page.
   */
  if (hours === 0) return words.minutes(minutes, formatNumber(minutes, locale));
  // "3 h 0 min" is a figure nobody writes. On the hour, say the hour.
  if (minutes === 0) return words.hours(hours, formatNumber(hours, locale));
  return words.hoursAndMinutes(
    hours,
    formatNumber(hours, locale),
    minutes,
    formatNumber(minutes, locale),
  );
}
