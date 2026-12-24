/**
 * The month the owner is in.
 *
 * Every date on the Overview page is a Cairo date, not the server's and not
 * the browser's. The server may be anywhere; the owner is in Cairo, and a
 * sale made at 11pm on the 31st belongs to that month however the machine
 * that recorded it had its clock set.
 *
 * Egypt is UTC+2 and has been since 2023, when summer time came back — but
 * it comes back in April and goes away in October, so the offset is not a
 * constant and cannot be written as one. The arithmetic below asks
 * `Intl.DateTimeFormat` what the Cairo wall clock reads, which knows the
 * rules and keeps knowing them when they change again.
 */

const CAIRO = "Africa/Cairo";

const parts = new Intl.DateTimeFormat("en-CA", {
  timeZone: CAIRO,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The Cairo calendar date of an instant, as 2026-12-24. */
export function cairoDay(at: Date): string {
  return parts.format(at);
}

/** The year and month an instant falls in, in Cairo. */
export function cairoMonth(at: Date): { year: number; month: number } {
  const [year, month] = cairoDay(at).split("-");
  return { year: Number(year), month: Number(month) };
}

/**
 * The instant a Cairo day begins, as UTC.
 *
 * Found rather than computed: guess midnight at a fixed offset, ask what
 * Cairo makes of the guess, and correct by the difference. Two rounds settle
 * it even on the two days a year the offset changes, because the second
 * guess is already within an hour of the answer.
 */
export function startOfCairoDay(year: number, month: number, day: number): Date {
  let guess = Date.UTC(year, month - 1, day, 0, 0, 0, 0);

  for (let round = 0; round < 2; round += 1) {
    const offset = cairoOffsetMs(new Date(guess));
    const corrected = Date.UTC(year, month - 1, day, 0, 0, 0, 0) - offset;
    if (corrected === guess) break;
    guess = corrected;
  }

  return new Date(guess);
}

/** The first instant of the month after this one, in Cairo. */
export function startOfNextCairoMonth(year: number, month: number): Date {
  return month === 12 ? startOfCairoDay(year + 1, 1, 1) : startOfCairoDay(year, month + 1, 1);
}

/** How many days the month has. February is the reason this is not a table. */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** "2026-12-24", from its three numbers. */
export function dayString(year: number, month: number, day: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${String(year)}-${pad(month)}-${pad(day)}`;
}

/** How far ahead of UTC Cairo is at this instant, in milliseconds. */
function cairoOffsetMs(at: Date): number {
  const wall = new Intl.DateTimeFormat("en-CA", {
    timeZone: CAIRO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);

  const read = (type: string): number =>
    Number(wall.find((part) => part.type === type)?.value ?? "0");

  const asUtc = Date.UTC(
    read("year"),
    read("month") - 1,
    read("day"),
    read("hour"),
    read("minute"),
    read("second"),
    at.getUTCMilliseconds(),
  );

  return asUtc - at.getTime();
}
