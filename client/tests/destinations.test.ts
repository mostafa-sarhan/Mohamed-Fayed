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
    expect(afterSignIn({ user: person(), lang: "en", next: "/en/account?tab=devices" })).toBe(
      "/en/account?tab=devices",
    );
  });

  it("refuses a next that leaves the site", () => {
    for (const next of ["https://evil.example/x", "//evil.example", "/\\evil.example"]) {
      const landed = afterSignIn({ user: person(), lang: "en", next });
      expect(landed).toBe("/en/account");
    }
  });

  it("sends an enrolled student into the course", () => {
    // The course's own front door, not a particular lesson: which lesson to
    // resume is the server's to decide, and it does so there. This side only
    // has to get them through the right door.
    expect(afterSignIn({ user: person({ isEnrolled: true }), lang: "en" })).toBe("/en/learn");
  });

  it("sends somebody who is not enrolled to their account", () => {
    expect(afterSignIn({ user: person(), lang: "en" })).toBe("/en/account");
  });

  it("stops at the device screen when a third device is in the way", () => {
    expect(
      afterSignIn({ user: person(), lang: "en", next: "/en/account", deviceLimit: true }),
    ).toBe("/en/devices");
  });

  it("keeps the language it was asked in", () => {
    expect(afterSignIn({ user: person(), lang: "ar" })).toBe("/ar/account");
    expect(afterSignIn({ user: person(), lang: "ar", next: "/ar/account" })).toBe("/ar/account");
  });

  it("does not stop an unconfirmed address at sign-in", () => {
    // Deliberate: the confirm page is where sign-*up* goes. Making sign-in a
    // dead end would leave somebody who ignored the first email unable to
    // reach the account page that resends it.
    expect(afterSignIn({ user: person({ emailVerified: false }), lang: "en" })).toBe("/en/account");
  });
});

describe("where joining the course goes", () => {
  it("sends a visitor to sign up, keeping the way back", () => {
    expect(joinCourse({ user: null, lang: "en" }, "/en#pricing")).toBe(
      "/en/register?next=%2Fen%23pricing",
    );
  });

  it("sends a visitor to sign up even with nowhere to come back to", () => {
    expect(joinCourse({ user: null, lang: "ar" })).toBe("/ar/register");
  });

  it("sends an unconfirmed address to confirm it first", () => {
    expect(joinCourse({ user: person({ emailVerified: false }), lang: "en" })).toBe(
      "/en/confirm-email",
    );
  });

  it("sends a confirmed account that has not bought to the next step", () => {
    // The payment stage changes this one line; the row stays.
    expect(joinCourse({ user: person(), lang: "en" })).toBe("/en/account");
  });

  it("sends a student who has the course to the course", () => {
    expect(joinCourse({ user: person({ isEnrolled: true }), lang: "ar" })).toBe("/ar/learn");
  });

  it("asks about confirmation before enrolment", () => {
    // An enrolment on an unconfirmed address should not happen, but if it
    // ever did, confirming is still the thing to do first.
    expect(
      joinCourse({ user: person({ emailVerified: false, isEnrolled: true }), lang: "en" }),
    ).toBe("/en/confirm-email");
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
