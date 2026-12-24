/**
 * When a day ends in Cairo.
 *
 * A coupon that "ends on 31 January" has to work all through the 31st for
 * the student holding it, and the student is in Cairo. The instant that day
 * ends was worked out by adding a flat two hours, on the stated grounds that
 * Egypt had not kept summer time since 2023 — which stopped being true in
 * 2023, when it was reinstated. From the last Friday of April to the last
 * Thursday of October, Cairo is three hours ahead, so every coupon ending in
 * those six months kept working for an hour into the next day.
 *
 * An hour either way is not a rounding error here: it is a coupon that is
 * supposed to be finished still taking money, in the half of the year the
 * course is most likely to be selling in.
 *
 * The dates below are read from the zone data rather than written in, which
 * is the whole point — Egypt has changed its mind about summer time four
 * times, and will again.
 */

import { describe, expect, it } from "vitest";
import { endOfDayInCairo } from "../src/modules/offer/services/offer.service.js";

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

/**
 * The rule, stated once: whatever instant comes back, a clock in Cairo reads
 * the last second of the day that was asked for.
 */
function endsTheDay(day: string): void {
  const end = endOfDayInCairo(day);
  expect(end).not.toBeNull();
  expect(inCairo(end!)).toBe(`${day} 23:59:59`);
}

describe("the last moment of a day in Cairo", () => {
  it("is 21:59:59.999 UTC in winter, when Cairo is two hours ahead", () => {
    endsTheDay("2027-01-31");
    expect(endOfDayInCairo("2027-01-31")?.toISOString()).toBe("2027-01-31T21:59:59.999Z");
  });

  it("is 20:59:59.999 UTC in summer, when Cairo is three hours ahead", () => {
    // This is the hour that was being given away.
    endsTheDay("2026-07-15");
    expect(endOfDayInCairo("2026-07-15")?.toISOString()).toBe("2026-07-15T20:59:59.999Z");
  });

  it("is right on the day the clocks go forward", () => {
    // 2026: summer time begins at midnight on Friday 24 April, so that
    // Friday ends on summer time.
    endsTheDay("2026-04-24");
    endsTheDay("2026-04-23");
    expect(endOfDayInCairo("2026-04-24")?.toISOString()).toBe("2026-04-24T20:59:59.999Z");
    expect(endOfDayInCairo("2026-04-23")?.toISOString()).toBe("2026-04-23T21:59:59.999Z");
  });

  it("is right on the day the clocks go back", () => {
    /*
     * 2026: summer time ends at the end of Thursday 29 October, so a Cairo
     * clock reads 23:59:59 twice that day. The day ends at the *second* one
     * — the later instant is the one after which the 29th is over, and a
     * coupon good until the end of the 29th is good until then.
     */
    endsTheDay("2026-10-29");
    expect(endOfDayInCairo("2026-10-29")?.toISOString()).toBe("2026-10-29T21:59:59.999Z");
    endsTheDay("2026-10-30");
    expect(endOfDayInCairo("2026-10-30")?.toISOString()).toBe("2026-10-30T21:59:59.999Z");
  });

  it("holds for the last day of every month of a year", () => {
    const lastDays = [
      "2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30",
      "2026-05-31", "2026-06-30", "2026-07-31", "2026-08-31",
      "2026-09-30", "2026-10-31", "2026-11-30", "2026-12-31",
    ];

    for (const day of lastDays) endsTheDay(day);
  });

  it("has nothing to say about a coupon with no last day", () => {
    expect(endOfDayInCairo(null)).toBeNull();
    expect(endOfDayInCairo("")).toBeNull();
    expect(endOfDayInCairo("   ")).toBeNull();
  });

  it("refuses a day it cannot read, rather than guessing", () => {
    expect(() => endOfDayInCairo("31/01/2027")).toThrow();
    expect(() => endOfDayInCairo("2027-1-31")).toThrow();
    expect(() => endOfDayInCairo("tomorrow")).toThrow();
  });
});
