import { afterEach, describe, expect, it } from "vitest";
import {
  forgetCheckout,
  recallCheckout,
  rememberCheckout,
} from "../src/features/course/checkout-memory";
import { clock, spoken } from "../src/features/course/lengths";
import { combineForTest } from "../src/features/course/use-outline";
import { moduleNumber } from "../src/features/course/numbering";
import { AR_LOCALE, EN_LOCALE } from "./helpers/i18n";
import { OUTLINE } from "./helpers/course";

/**
 * The course page's arithmetic and its memory, away from any rendering.
 *
 * Each of these is somewhere a wrong answer is a lie on the page rather than
 * a wobble in the layout: a length that says 0:00 for a lesson nobody
 * measured, a count of free lessons that came from the bundle rather than the
 * server, a discount code read back out of storage unchecked.
 */

const WORDS = {
  hoursAndMinutes: (_h: number, hours: string, _m: number, minutes: string) =>
    `${hours} h ${minutes} min`,
  hours: (_h: number, hours: string) => `${hours} h`,
  minutes: (_m: number, minutes: string) => `${minutes} min`,
};

describe("how long a lesson is", () => {
  it("reads as a clock", () => {
    expect(clock(500, EN_LOCALE)).toBe("8:20");
    expect(clock(3_725, EN_LOCALE)).toBe("62:05");
  });

  it("pads the seconds with the locale's own zero", () => {
    // Not an ASCII "0" glued to an Arabic digit: the pad has to come from the
    // same set as the figure or "8:05" arrives with two different zeros.
    expect(clock(305, EN_LOCALE)).toBe("5:05");
    expect(clock(305, AR_LOCALE)).toBe("5:05");
  });

  it("says nothing at all for a length nobody measured", () => {
    // Rather than "0:00", which is a claim about the lesson.
    expect(clock(null, EN_LOCALE)).toBeNull();
    expect(clock(Number.NaN, EN_LOCALE)).toBeNull();
    expect(clock(-5, EN_LOCALE)).toBeNull();
  });

  it("rounds to the nearest second rather than cutting", () => {
    expect(clock(119.6, EN_LOCALE)).toBe("2:00");
  });
});

describe("how long the course is", () => {
  it("is a sentence, not a clock", () => {
    // "404:00" means nothing to anybody.
    expect(spoken(24_240, EN_LOCALE, WORDS)).toBe("6 h 44 min");
  });

  it("leaves the hours out below one", () => {
    expect(spoken(2_747, EN_LOCALE, WORDS)).toBe("46 min");
  });

  it("leaves the minutes out when there are none", () => {
    // "3 h 0 min" counts a thing there is none of.
    expect(spoken(10_800, EN_LOCALE, WORDS)).toBe("3 h");
  });

  it("says nothing when there is nothing to say", () => {
    expect(spoken(null, EN_LOCALE, WORDS)).toBeNull();
    expect(spoken(0, EN_LOCALE, WORDS)).toBeNull();
  });
});

describe("what the page knows before the server answers", () => {
  it("draws the built-in modules, and claims nothing about lessons", () => {
    const way = combineForTest("en", null);

    expect(way.modules).toHaveLength(8);
    expect(way.modules[0]?.title).toBe("Introduction");
    // Every claim that would need the server is withheld.
    expect(way.modules.every((module) => module.lessons.length === 0)).toBe(true);
    expect(way.lessonsTotal).toBe(0);
    expect(way.secondsTotal).toBeNull();
    expect(way.freeLessons).toEqual([]);
    expect(way.isLive).toBe(false);
  });

  it("uses the server's modules once they arrive, counts and all", () => {
    const way = combineForTest("en", OUTLINE);

    expect(way.modules.map((module) => module.title)).toEqual([
      "Introduction",
      "AI Fundamentals",
    ]);
    expect(way.lessonsTotal).toBe(5);
    expect(way.secondsTotal).toBe(2_747);
    expect(way.freeLessons.map((lesson) => lesson.id)).toEqual(["l1", "l2"]);
    expect(way.isLive).toBe(true);
  });

  it("takes each module's sentence from the owner, not from a list by position", () => {
    /*
     * This used to be the other way round, and the owner found out why it
     * could not stay that way: the sentences came from the home page's
     * eight-module list, matched by position, so the fourth module always
     * wore the fourth sentence whatever he had called it or where he had
     * moved it. His own words, or none.
     */
    const his = {
      ...OUTLINE,
      modules: [
        { id: "m1", title: "Renamed by the owner", description: "His own sentence.", lessons: [] },
        { id: "m2", title: "Second", description: null, lessons: [] },
      ],
    };
    const way = combineForTest("en", his);

    expect(way.modules[0]?.title).toBe("Renamed by the owner");
    expect(way.modules[0]?.summary).toBe("His own sentence.");
    // Not "Understand the fundamentals…", which is what the built-in list
    // has in second place.
    expect(way.modules[1]?.summary).toBeNull();
  });

  it("still draws the built-in eight while nothing is published", () => {
    /* The one place the written list is still read: the server has said
       nothing, so there is no owner's text to be wrong about. */
    const way = combineForTest("en", null);

    expect(way.modules).toHaveLength(8);
    expect(way.modules[0]?.summary).not.toBeNull();
    expect(way.isLive).toBe(false);
  });

  it("numbers modules from 00, in his order, in both languages", () => {
    expect(moduleNumber(0)).toBe("00");
    expect(moduleNumber(7)).toBe("07");
    expect(moduleNumber(9)).toBe("09");
    expect(moduleNumber(10)).toBe("10");
    // Western digits in Arabic too: the figure labels a module, it does not
    // count anything, and the design draws Latin figures on both sides.
    expect(moduleNumber(3)).toBe("03");
  });
});

describe("what the page remembers across signing up", () => {
  afterEach(() => forgetCheckout());

  it("gives the code and the way to pay back", () => {
    rememberCheckout({ code: "FAYED10", method: "instapay" });
    expect(recallCheckout()).toEqual({ code: "FAYED10", method: "instapay" });
  });

  it("is empty on a first visit", () => {
    expect(recallCheckout()).toEqual({ code: null, method: null });
  });

  it("forgets it when there is nothing left to remember", () => {
    rememberCheckout({ code: "FAYED10", method: null });
    rememberCheckout({ code: null, method: null });
    expect(sessionStorage.getItem("checkout")).toBeNull();
  });

  it("refuses what it finds if it is not what it wrote", () => {
    /*
     * Anything running on this origin can write to session storage, and what
     * comes out of it goes into an input and then to the server. So it is
     * checked on the way out, not trusted because this module wrote it.
     */
    sessionStorage.setItem("checkout", "not json at all");
    expect(recallCheckout()).toEqual({ code: null, method: null });

    sessionStorage.setItem("checkout", JSON.stringify({ code: 42, method: "bank" }));
    expect(recallCheckout()).toEqual({ code: null, method: null });

    sessionStorage.setItem("checkout", JSON.stringify({ code: "X".repeat(900), method: "card" }));
    // The code is dropped for being far longer than any code; the method,
    // which is valid, is kept.
    expect(recallCheckout()).toEqual({ code: null, method: "card" });
  });

  it("never remembers a price", () => {
    rememberCheckout({ code: "FAYED10", method: "card" });
    // The whole reason this stores a code and not an amount: a code that
    // stopped working between the two visits has to be caught, and it can
    // only be caught by asking again.
    expect(sessionStorage.getItem("checkout")).not.toMatch(/\d{3}/u);
  });
});
