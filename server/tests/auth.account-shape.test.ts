/**
 * What the server says about the person who is signed in.
 *
 * Two facts that used not to be there, and both decide what the browser does
 * before it can ask a second question: whether the address has been confirmed,
 * and whether there is a live enrolment behind it. Between them they settle
 * where a sign-in lands and whether the navbar offers to enrol or to carry on
 * learning, so getting them from the sign-in answer itself is the difference
 * between a page that is right on the first paint and one that corrects
 * itself a moment later.
 *
 * And the third fact: there may be no name at all. Signing up takes an email
 * and a password, so for almost everybody `name` is null, and everything that
 * prints a person has to work without one.
 */
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { displayName, greetingName } from "../src/lib/display-name.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  cookieValue,
  createCourse,
  createUser,
  enrol,
  errorOf,
  resetDatabase,
  revokeEnrolment,
  userOf,
  VALID_PASSWORD,
} from "./setup/helpers.js";

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

/** Signs in and hands back the cookie header and the body. */
async function signIn(email: string) {
  const res = await request(app)
    .post("/api/auth/login")
    .send({ email, password: VALID_PASSWORD });
  expect(res.status).toBe(200);
  return { res, cookie: `at=${cookieValue(res, "at") ?? ""}` };
}

describe("isEnrolled", () => {
  it("is false for somebody who has never enrolled", async () => {
    const user = await createUser({ email: "nobody@example.com" });

    const { res, cookie } = await signIn(user.email);
    expect(userOf(res).isEnrolled).toBe(false);

    const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(userOf(me).isEnrolled).toBe(false);
  });

  it("is true while the enrolment stands", async () => {
    const user = await createUser({ email: "student@example.com" });
    const course = await createCourse();
    await enrol(user.id, course.id);

    const { res, cookie } = await signIn(user.email);
    expect(userOf(res).isEnrolled).toBe(true);

    const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(userOf(me).isEnrolled).toBe(true);
  });

  /**
   * A free grant is access.
   *
   * Not "has paid": the owner gives the course away — to a friend, to someone
   * whose transfer went wrong, to a student who complained — and that person
   * can watch it. Reading the payment instead of the enrolment would lock
   * every one of them out.
   */
  it("is true for a grant with no payment behind it", async () => {
    const user = await createUser({ email: "guest@example.com" });
    const course = await createCourse();
    const enrolment = await enrol(user.id, course.id);
    expect(enrolment.paymentId).toBeNull();

    const { res } = await signIn(user.email);
    expect(userOf(res).isEnrolled).toBe(true);
  });

  /**
   * And a revoked one is not. The row stays — that is the point of revoking
   * rather than deleting — so the question has to be about `revokedAt` and
   * not about whether a row exists.
   */
  it("goes back to false when the enrolment is revoked", async () => {
    const user = await createUser({ email: "revoked@example.com" });
    const course = await createCourse();
    const enrolment = await enrol(user.id, course.id);
    await revokeEnrolment(enrolment.id);

    // The row is still there.
    expect(await prisma.enrollment.count({ where: { userId: user.id } })).toBe(1);

    const { res, cookie } = await signIn(user.email);
    expect(userOf(res).isEnrolled).toBe(false);

    const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(userOf(me).isEnrolled).toBe(false);
  });

  /** It follows the row, not the session: revoking mid-session shows up at once. */
  it("follows the database rather than the session it was minted with", async () => {
    const user = await createUser({ email: "mid@example.com" });
    const course = await createCourse();
    const enrolment = await enrol(user.id, course.id);

    const { cookie } = await signIn(user.email);
    expect(userOf(await request(app).get("/api/auth/me").set("Cookie", cookie)).isEnrolled).toBe(
      true,
    );

    await revokeEnrolment(enrolment.id);

    expect(userOf(await request(app).get("/api/auth/me").set("Cookie", cookie)).isEnrolled).toBe(
      false,
    );
  });

  it("is not something a signed-out visitor can ask for", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("UNAUTHENTICATED");
  });
});

describe("emailVerified", () => {
  it("says so both ways round, on sign-in and on /me", async () => {
    const unconfirmed = await createUser({ email: "new@example.com" });
    const confirmed = await createUser({ email: "old@example.com", emailVerified: true });

    expect(userOf((await signIn(unconfirmed.email)).res).emailVerified).toBe(false);
    expect(userOf((await signIn(confirmed.email)).res).emailVerified).toBe(true);

    const { cookie } = await signIn(confirmed.email);
    expect(userOf(await request(app).get("/api/auth/me").set("Cookie", cookie)).emailVerified).toBe(
      true,
    );
  });
});

describe("an account with no name", () => {
  it("is what signing up makes, and every answer about it says null", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: "nameless@example.com", password: VALID_PASSWORD });

    expect(res.status).toBe(201);
    expect(userOf(res).name).toBeNull();
    expect((await prisma.user.findUniqueOrThrow({ where: { email: "nameless@example.com" } })).name)
      .toBeNull();
  });

  it("signs in and reads /me without one", async () => {
    const user = await createUser({ email: "plain@example.com", name: null });

    const { res, cookie } = await signIn(user.email);
    expect(userOf(res).name).toBeNull();

    const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(me.status).toBe(200);
    expect(userOf(me).name).toBeNull();
    expect(userOf(me).email).toBe("plain@example.com");
  });

  it("is refused a name in the sign-up body rather than quietly given one", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ name: "Sara", email: "sara@example.com", password: VALID_PASSWORD });

    expect(res.status).toBe(422);
    expect(await prisma.user.count()).toBe(0);
  });
});

describe("what to call somebody", () => {
  it("falls back to the email, and never to an empty line", () => {
    expect(displayName({ name: "Sara Ali", email: "s@example.com" })).toBe("Sara Ali");
    expect(displayName({ name: null, email: "s@example.com" })).toBe("s@example.com");
    expect(displayName({ name: "   ", email: "s@example.com" })).toBe("s@example.com");
  });

  /**
   * Decided on the trimmed value, returned untouched.
   *
   * The CSV's formula escaping reads the first character of the cell, so a
   * name beginning with a tab has to arrive with that tab still on it.
   */
  it("does not quietly edit the name it was given", () => {
    expect(displayName({ name: "\tHYPERLINK", email: "s@example.com" })).toBe("\tHYPERLINK");
    expect(displayName({ name: "  Sara  ", email: "s@example.com" })).toBe("  Sara  ");
  });

  /** An email greeting would rather say nothing than say an address. */
  it("has no greeting to offer when there is no name", () => {
    expect(greetingName({ name: "Sara" })).toBe("Sara");
    expect(greetingName({ name: null })).toBeNull();
    expect(greetingName({ name: "  " })).toBeNull();
  });
});
