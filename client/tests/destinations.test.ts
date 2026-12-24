import { describe, expect, it } from "vitest";
import { afterSignIn, isLearner, joinCourse } from "../src/features/auth/destinations";
import type { User } from "../src/features/auth/auth.types";

/**
 * Where people go, one row of the table at a time.
 *
 * These two functions are the only answer on the site to "signed in, now
 * what?" and "they pressed join, now what?", so every branch of each has a
 * test here by name. A wrong answer is not a visual bug: it is a student who
 * paid and lands on a price, or a visitor dropped into a course they have not
 * bought.
 */

function person(overrides: Partial<User> = {}): User {
  return {
    id: "u1",
    name: null,
    email: "student@example.com",
    avatarUrl: null,
    role: "STUDENT",
    emailVerified: true,
    isEnrolled: false,
    ...overrides,
  };
}

describe("where a sign-in lands", () => {
  it("follows a safe next", () => {
    expect(afterSignIn({ user: person(), lang: "en", next: "/en/devices?from=login" })).toBe(
      "/en/devices?from=login",
    );
  });

  it("refuses a next that leaves the site", () => {
    for (const next of ["https://evil.example/x", "//evil.example", "/\\evil.example"]) {
      const landed = afterSignIn({ user: person(), lang: "en", next });
      expect(landed).toBe("/en/course#pay");
    }
  });

  it("sends an enrolled student into the course", () => {
    // The course's own front door, not a particular lesson: which lesson to
    // resume is the server's to decide, and it does so there. This side only
    // has to get them through the right door.
    expect(afterSignIn({ user: person({ isEnrolled: true }), lang: "en" })).toBe("/en/learn");
  });

  /*
   * This row used to end at the account page, which no longer exists.
   *
   * It is the payment section now, and not only because something had to
   * replace it: somebody signs in *in the middle of buying*, and landing
   * them on `#pay` puts them back where they stopped, with the coupon they
   * had applied still applied.
   */
  it("sends somebody who is not enrolled to the price, where they stopped", () => {
    expect(afterSignIn({ user: person(), lang: "en" })).toBe("/en/course#pay");
  });

  it("stops at the device screen when a third device is in the way", () => {
    expect(
      afterSignIn({ user: person(), lang: "en", next: "/en/course", deviceLimit: true }),
    ).toBe("/en/devices");
  });

  it("keeps the language it was asked in", () => {
    expect(afterSignIn({ user: person(), lang: "ar" })).toBe("/ar/course#pay");
    expect(afterSignIn({ user: person(), lang: "ar", next: "/ar/devices" })).toBe("/ar/devices");
  });

  it("does not stop an unconfirmed address at sign-in", () => {
    // Deliberate: the confirm page is where sign-*up* goes. Making sign-in a
    // dead end would leave somebody who ignored the first email unable to
    // reach the account page that resends it.
    expect(afterSignIn({ user: person({ emailVerified: false }), lang: "en" })).toBe(
      "/en/course#pay",
    );
  });
});

describe("where joining the course goes", () => {
  /*
   * Four rungs became two, and the three that went are the point.
   *
   * A visitor used to be sent to a sign-up form and an unconfirmed address
   * to the confirm-email page — a button reading "Join the course" answered
   * with a form, by a site that had not yet said what the course is, what it
   * costs, or let anybody watch a minute of it. All of that is on the course
   * page, which asks for nothing; the asking moved to the one button there
   * that takes money.
   */
  it("sends a visitor to the course page, at the price", () => {
    expect(joinCourse({ user: null, lang: "en" })).toBe("/en/course#pay");
  });

  it("does the same in Arabic", () => {
    expect(joinCourse({ user: null, lang: "ar" })).toBe("/ar/course#pay");
  });

  it("sends an unconfirmed address there too", () => {
    // It is asked for on the page, by the button that needs it, and not
    // before somebody has seen anything.
    expect(joinCourse({ user: person({ emailVerified: false }), lang: "en" })).toBe(
      "/en/course#pay",
    );
  });

  it("sends a confirmed account that has not bought to the same place", () => {
    expect(joinCourse({ user: person(), lang: "en" })).toBe("/en/course#pay");
  });

  it("sends a student who has the course to the course", () => {
    expect(joinCourse({ user: person({ isEnrolled: true }), lang: "ar" })).toBe("/ar/learn");
  });

  it("takes an enrolled student to the course even on an unconfirmed address", () => {
    // An enrolment on an unconfirmed address should not happen. If it ever
    // did, they have paid, and the lessons are what they paid for.
    expect(
      joinCourse({ user: person({ emailVerified: false, isEnrolled: true }), lang: "en" }),
    ).toBe("/en/learn");
  });
});

describe("who counts as a learner", () => {
  it("is nobody when signed out", () => {
    expect(isLearner(null)).toBe(false);
  });

  it("is an account with a live enrolment", () => {
    expect(isLearner(person({ isEnrolled: true }))).toBe(true);
    expect(isLearner(person())).toBe(false);
  });
});
