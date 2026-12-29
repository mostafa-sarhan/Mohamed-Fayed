/**
 * Cairo's clock, which is now worked out in exactly one place.
 *
 * There used to be two: `lib/time/cairo.ts`, which the coupon dates use, and
 * a second copy under the Overview service with its own `cairoOffsetMs`, its
 * own locale and its own way of reading the hour. They agreed — which is the
 * dangerous kind of duplicate, because nothing fails while they do, and the
 * next change to Egypt's summer time only has to be made in one of them to
 * put the coupon dates and the owner's month a day apart.
 *
 * So these cover the merged helpers on the two days that can tell a correct
 * implementation from a nearly correct one. Egypt moves the clocks **at
 * midnight**, which makes those two days the whole problem rather than an
 * edge of it: on one of them the first moment of the day does not exist, and
 * on the other the last second of the day happens twice.
 *
 * The instants are read from the zone data, not written in — Egypt has
 * changed its mind about summer time repeatedly and will again. What is
 * asserted is the rule: whatever comes back, a clock in Cairo agrees.
 */

import { describe, expect, it } from "vitest";
import {
  cairoDay,
  cairoMonth,
  cairoOffsetMs,
  dayString,
  daysInMonth,
  endOfCairoDay,
  startOfCairoDay,
  startOfNextCairoMonth,
} from "../src/lib/time/cairo.js";

/** What a Cairo clock reads at an instant, as "YYYY-MM-DD HH:MM:SS". */
function inCairo(at: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(at);

  const get = (type: string): string => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")}`;
}

/** The calendar day after one, which February and December both complicate. */
function nextCairoDate(year: number, month: number, day: number): [number, number, number] {
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return [next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate()];
}

const HOUR = 3_600_000;

describe("how far ahead of UTC Cairo is", () => {
  it("is two hours in winter and three in summer, from the zone data", () => {
    expect(cairoOffsetMs(new Date("2026-01-15T12:00:00Z"))).toBe(2 * HOUR);
    expect(cairoOffsetMs(new Date("2026-07-15T12:00:00Z"))).toBe(3 * HOUR);
  });
});

describe("the first instant of a day in Cairo", () => {
  it("is midnight as a clock there reads it, on an ordinary day", () => {
    const start = startOfCairoDay(2026, 12, 24);

    expect(inCairo(start)).toBe("2026-12-24 00:00:00");
    expect(start.toISOString()).toBe("2026-12-23T22:00:00.000Z");
  });

  it("is midnight in summer too, an hour earlier in UTC", () => {
    const start = startOfCairoDay(2026, 7, 15);

    expect(inCairo(start)).toBe("2026-07-15 00:00:00");
    expect(start.toISOString()).toBe("2026-07-14T21:00:00.000Z");
  });

  /**
   * Summer time begins at midnight on Friday 24 April 2026: the clocks go
   * straight from 23:59:59 on the 23rd to 01:00:00 on the 24th. The 24th has
   * no midnight to return, so what comes back is the instant of the jump —
   * the first moment of that day that exists at all.
   */
  it("is the instant the hour was skipped, on the day the clocks go forward", () => {
    const start = startOfCairoDay(2026, 4, 24);

    expect(start.toISOString()).toBe("2026-04-23T22:00:00.000Z");
    expect(inCairo(start)).toBe("2026-04-24 01:00:00");

    // And it is genuinely inside the 24th, not the tail of the 23rd.
    expect(cairoDay(start)).toBe("2026-04-24");
    // Nothing of the 24th happens before it.
    expect(cairoDay(new Date(start.getTime() - 1))).toBe("2026-04-23");
  });

  /**
   * Summer time ends at the end of Thursday 29 October 2026, so 23:00 that
   * day happens twice. The 30th has one midnight and this is it.
   */
  it("is the one midnight there is, on the day the clocks go back", () => {
    const start = startOfCairoDay(2026, 10, 30);

    expect(start.toISOString()).toBe("2026-10-29T22:00:00.000Z");
    expect(inCairo(start)).toBe("2026-10-30 00:00:00");
    expect(cairoDay(new Date(start.getTime() - 1))).toBe("2026-10-29");
  });

  it("starts the day the clocks go back at its own midnight", () => {
    const start = startOfCairoDay(2026, 10, 29);

    expect(start.toISOString()).toBe("2026-10-28T21:00:00.000Z");
    expect(inCairo(start)).toBe("2026-10-29 00:00:00");
  });
});

/**
 * The two ends have to meet: the instant one day begins is the instant after
 * the last one ends, on the change days as much as any other.
 */
describe("the start and the end of the same day", () => {
  for (const [label, year, month, day] of [
    ["an ordinary winter day", 2026, 12, 24],
    ["an ordinary summer day", 2026, 7, 15],
    ["the day the clocks go forward", 2026, 4, 24],
    ["the day before they go forward", 2026, 4, 23],
    ["the day the clocks go back", 2026, 10, 29],
    ["the day after they go back", 2026, 10, 30],
  ] as const) {
    it(`leave no gap and no overlap on ${label}`, () => {
      const end = endOfCairoDay(year, month, day);
      const nextStart = startOfCairoDay(...nextCairoDate(year, month, day));

      // The day's last millisecond and the next day's first are consecutive.
      expect(nextStart.getTime() - end.getTime()).toBe(1);
      expect(cairoDay(end)).toBe(dayString(year, month, day));
    });
  }
});

describe("the month an instant falls in, in Cairo", () => {
  it("is the owner's month, not the server's", () => {
    // 11pm on the 31st in Cairo is still the 31st, though UTC has moved on.
    expect(cairoMonth(new Date("2026-01-31T21:30:00Z"))).toEqual({ year: 2026, month: 1 });
    expect(cairoDay(new Date("2026-01-31T21:30:00Z"))).toBe("2026-01-31");

    // And an instant UTC calls the 31st can already be the 1st there.
    expect(cairoMonth(new Date("2026-01-31T22:30:00Z"))).toEqual({ year: 2026, month: 2 });
    expect(cairoDay(new Date("2026-01-31T22:30:00Z"))).toBe("2026-02-01");
  });

  it("rolls into the next month, and over the end of the year", () => {
    expect(startOfNextCairoMonth(2026, 4).toISOString()).toBe("2026-04-30T21:00:00.000Z");
    expect(inCairo(startOfNextCairoMonth(2026, 4))).toBe("2026-05-01 00:00:00");
    expect(inCairo(startOfNextCairoMonth(2026, 12))).toBe("2027-01-01 00:00:00");
  });

  it("knows how long each month is, February included", () => {
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 12)).toBe(31);
  });

  it("writes a day as the overview reads it", () => {
    expect(dayString(2026, 12, 24)).toBe("2026-12-24");
    expect(dayString(2026, 1, 5)).toBe("2026-01-05");
  });
});
