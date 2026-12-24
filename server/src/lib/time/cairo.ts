/**
 * Cairo's clock, read from the zone data rather than assumed.
 *
 * Everything this application dates for a person is dated in Cairo: the
 * course is sold there, and a coupon that "ends on 31 January" means the end
 * of the 31st as the student's own phone shows it — not midnight UTC, which
 * is 2am on the 1st there, and not midnight wherever the server happens to be
 * running, which in a container is usually UTC.
 *
 * **Why the zone data and not an offset.** Cairo is two hours ahead of UTC
 * in winter and three in summer. The offset used to be written in as a flat
 * two hours, with a note explaining that Egypt had not observed summer time
 * since 2023 — it was reinstated in 2023, and has been kept every year
 * since. Egypt has now changed its mind about summer time several times, so
 * the lesson is not "use three hours in summer": it is that no number
 * belongs in this file at all. `Intl` carries the IANA database, Node ships
 * it, and it is updated with the runtime.
 */

/** The one formatter, built once: constructing these is not cheap. */
const CAIRO_CLOCK = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

/**
 * What a Cairo clock reads at an instant, as numbers.
 *
 * The one place the formatter is asked anything, so every helper below is
 * reading the same clock. The locale is only there to make the formatter
 * legal — nothing here depends on how it would arrange the parts, which is
 * the mistake that put a second copy of this file in the overview: it
 * formatted with `en-CA` and relied on that locale writing a date as
 * "2026-12-24". `dayString` builds the string instead.
 */
function cairoParts(at: Date): Record<Intl.DateTimeFormatPartTypes, number> {
  const parts = CAIRO_CLOCK.formatToParts(at);
  const read = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");

  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    // Midnight comes back as 24 from some versions of ICU.
    hour: read("hour") % 24,
    minute: read("minute"),
    second: read("second"),
  } as Record<Intl.DateTimeFormatPartTypes, number>;
}

/**
 * How far ahead of UTC Cairo is at a given instant, in milliseconds.
 *
 * Worked out by asking what a Cairo clock reads at that instant and treating
 * the answer as though it were UTC: the difference between the two is the
 * offset, whatever rule produced it.
 */
export function cairoOffsetMs(at: Date): number {
  const wall = cairoParts(at);

  const wallClock = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second,
    // Offsets are whole minutes, so the milliseconds are the instant's own.
    at.getUTCMilliseconds(),
  );

  return wallClock - at.getTime();
}

/**
 * The instant a Cairo wall-clock time happens, as UTC.
 *
 * Two passes, which is what the offset depending on the answer requires: the
 * first guess uses the offset in force at the same clock reading in UTC, and
 * the second uses the offset in force at the instant that guess produced.
 * Anything further is a third pass that would change nothing — the offset
 * moves by an hour, and the correction is already inside that hour.
 *
 * **The two awkward days are both deliberate.** When the clocks go back, a
 * reading like 23:59:59 happens twice; the later of the two is returned,
 * which for the end of a day is the right one — it is the instant after
 * which that day is genuinely over. When they go forward an hour does not
 * exist at all; a reading inside it lands on the instant the hour was
 * skipped at, which is the nearest thing to it that is a real time.
 */
export function cairoWallClockToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number,
): Date {
  const asIfUtc = Date.UTC(year, month - 1, day, hour, minute, second, ms);

  const firstGuess = asIfUtc - cairoOffsetMs(new Date(asIfUtc));
  return new Date(asIfUtc - cairoOffsetMs(new Date(firstGuess)));
}

/**
 * The last instant of a given day in Cairo: 23:59:59.999 on that date, as
 * the clock there reads it.
 */
export function endOfCairoDay(year: number, month: number, day: number): Date {
  return cairoWallClockToUtc(year, month, day, 23, 59, 59, 999);
}

/**
 * The first instant of a given day in Cairo.
 *
 * The same two-pass arithmetic as everything above, and deliberately so:
 * this used to be a second implementation of it, with its own copy of
 * `cairoOffsetMs` that built a formatter on every call, in
 * `modules/admin/services/overview/cairo.ts`. Two files working out Cairo's
 * offset is two places for the next change in Egypt's mind to be handled
 * differently, and the overview's copy was already drifting — a different
 * locale, a different way of reading the hour.
 *
 * **The day the clocks go forward has no midnight.** Egypt moves them at
 * 00:00 on the last Friday of April, so 24 April 2026 begins at 01:00. What
 * comes back then is the instant of the jump, which is that day's first real
 * moment — the honest answer, and the one the month's arithmetic wants.
 */
export function startOfCairoDay(year: number, month: number, day: number): Date {
  return cairoWallClockToUtc(year, month, day, 0, 0, 0, 0);
}

/** The first instant of the month after this one, in Cairo. */
export function startOfNextCairoMonth(year: number, month: number): Date {
  return month === 12 ? startOfCairoDay(year + 1, 1, 1) : startOfCairoDay(year, month + 1, 1);
}

/** The Cairo calendar date of an instant, as 2026-12-24. */
export function cairoDay(at: Date): string {
  const wall = cairoParts(at);
  return dayString(wall.year, wall.month, wall.day);
}

/** The year and month an instant falls in, in Cairo. */
export function cairoMonth(at: Date): { year: number; month: number } {
  const wall = cairoParts(at);
  return { year: wall.year, month: wall.month };
}

/**
 * How many days the month has. February is the reason this is not a table.
 *
 * Plain calendar arithmetic rather than anything to do with Cairo, and here
 * because the month this application counts in is always a Cairo month.
 */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** "2026-12-24", from its three numbers. */
export function dayString(year: number, month: number, day: number): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${String(year)}-${pad(month)}-${pad(day)}`;
}
