import { EnrollmentSource, Role } from "@prisma/client";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { issueEmailTokenTo } from "../src/lib/auth/email-tokens.js";
import { setGoogleVerifier } from "../src/lib/auth/google.js";
import { RATE_LIMITS, resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  clearFakeMailer,
  cookieHeader,
  cookieValue,
  createCourse,
  createUser,
  errorOf,
  fakeGoogleVerifier,
  resetDatabase,
  settleEmail,
  useFakeMailer,
  userOf,
  VALID_PASSWORD,
} from "./setup/helpers.js";

/**
 * Correcting an address nobody has confirmed.
 *
 * It exists because paying no longer waits for the confirmation, so a
 * mistyped address is one a course can be bought on. Half of these tests are
 * the way out working; the other half are about the stranger who owns the
 * mistyped address and has our letter in his inbox.
 */

const WRONG = "naida@example.com";
const RIGHT = "nadia@example.com";

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
  setGoogleVerifier(null);
});

async function signUp(email = WRONG): Promise<string> {
  const res = await request(app)
    .post("/api/auth/register")
    .send({ email, password: VALID_PASSWORD });
  expect(res.status).toBe(201);
  await settleEmail();
  return cookieHeader({ at: cookieValue(res, "at") ?? "" });
}

function change(cookies: string, email = RIGHT, password = VALID_PASSWORD) {
  return request(app)
    .post("/api/auth/change-email")
    .set("Cookie", cookies)
    .send({ email, password });
}

const confirm = (token: string) => request(app).post("/api/auth/verify-email").send({ token });

describe("POST /api/auth/change-email", () => {
  it("moves the account and writes to the new address", async () => {
    const mail = useFakeMailer();
    const cookies = await signUp();

    const res = await change(cookies, "  Nadia@Example.com ");
    await settleEmail();

    expect(res.status).toBe(200);
    expect(userOf(res).email).toBe(RIGHT);
    expect(userOf(res).emailVerified).toBe(false);
    expect(mail.last()?.to).toBe(RIGHT);

    // And the letter that went to the right address works.
    expect((await confirm(mail.token())).body).toEqual({ ok: true, email: RIGHT });
  });

  it("kills the link already sitting in the wrong inbox", async () => {
    const mail = useFakeMailer();
    const cookies = await signUp();
    const stranger = mail.token();

    await change(cookies);

    expect((await confirm(stranger)).status).toBe(400);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: RIGHT } });
    expect(user.emailVerifiedAt).toBeNull();
  });

  it("kills a password reset sent there as well", async () => {
    const mail = useFakeMailer();
    const cookies = await signUp();
    await request(app).post("/api/auth/forgot-password").send({ email: WRONG });
    await settleEmail();
    const stranger = mail.token();

    await change(cookies);

    const res = await request(app)
      .post("/api/auth/reset-password")
      .send({ token: stranger, password: "a stranger's password" });
    expect(res.status).toBe(400);

    // The person who made the account still has it.
    const back = await request(app)
      .post("/api/auth/login")
      .send({ email: RIGHT, password: VALID_PASSWORD });
    expect(back.status).toBe(200);
  });

  it("mints nothing for an address the account has left", async () => {
    useFakeMailer();
    const cookies = await signUp();
    const before = await prisma.user.findUniqueOrThrow({ where: { email: WRONG } });
    await change(cookies);
    await settleEmail();

    // A letter that was still being written when the address was corrected.
    expect(await issueEmailTokenTo(before, "VERIFY_EMAIL")).toBeNull();
  });

  it("asks for the password again, and says so without ending the session", async () => {
    useFakeMailer();
    const cookies = await signUp();

    const res = await change(cookies, RIGHT, "not the password");

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe("WRONG_PASSWORD");
    expect(await prisma.user.count({ where: { email: WRONG } })).toBe(1);
  });

  it("never takes an address somebody else has", async () => {
    useFakeMailer();
    await createUser({ email: RIGHT, emailVerified: true });
    const cookies = await signUp();

    const res = await change(cookies);

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("EMAIL_TAKEN");
    expect(await prisma.user.count({ where: { email: WRONG } })).toBe(1);
  });

  it("refuses once the address is confirmed", async () => {
    const mail = useFakeMailer();
    const cookies = await signUp();
    await confirm(mail.token());

    const res = await change(cookies);

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("EMAIL_ALREADY_CONFIRMED");
  });

  it("needs a session, and takes nothing but the two fields", async () => {
    useFakeMailer();
    expect((await change("")).status).toBe(401);

    const cookies = await signUp();
    const res = await request(app)
      .post("/api/auth/change-email")
      .set("Cookie", cookies)
      .send({ email: RIGHT, password: VALID_PASSWORD, role: Role.OWNER });
    expect(res.status).toBe(422);
  });

  it("stops somebody guessing the password through it", async () => {
    useFakeMailer();
    const cookies = await signUp();
    const { limit } = RATE_LIMITS.changeEmailPerUser;

    for (let i = 0; i < limit; i += 1) {
      expect((await change(cookies, `guess-${String(i)}@example.com`, "no")).status).toBe(403);
    }
    expect((await change(cookies)).status).toBe(429);
  });
});

describe("an account that bought the course before confirming", () => {
  it("keeps the course when its owner comes back through Google", async () => {
    useFakeMailer();
    await signUp(RIGHT);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: RIGHT } });
    const course = await createCourse({ isPublished: true });
    await prisma.enrollment.create({
      data: { userId: user.id, courseId: course.id, source: EnrollmentSource.CARD },
    });

    setGoogleVerifier(fakeGoogleVerifier({ sub: "google-1", email: RIGHT }));
    const res = await request(app).post("/api/auth/google").send({ credential: "token" });

    expect(res.status).toBe(200);
    expect(userOf(res).id).toBe(user.id);
    expect(userOf(res)).toMatchObject({ emailVerified: true, isEnrolled: true });
  });
});
