import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { hashEmailToken, VERIFY_EMAIL_TTL_MS } from "../src/lib/auth/email-tokens.js";
import { setGoogleVerifier } from "../src/lib/auth/google.js";
import { RATE_LIMITS, resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  clearFakeMailer,
  cookieHeader,
  cookieValue,
  createUser,
  errorOf,
  fakeGoogleVerifier,
  liveTokenCount,
  resetDatabase,
  settleEmail,
  useFakeMailer,
  userOf,
  VALID_PASSWORD,
} from "./setup/helpers.js";
import { confirmEmailSubject } from "../src/lib/mail/mail-templates.js";

const body = {
  email: "nadia@example.com",
  password: VALID_PASSWORD,
};

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

afterEach(async () => {
  // Any send still in flight finishes against the fake, not the real mailer.
  await settleEmail();
  clearFakeMailer();
  setGoogleVerifier(null);
});

/** Registers and returns the confirmation token that was emailed. */
async function registerAndGetToken(mail: ReturnType<typeof useFakeMailer>): Promise<string> {
  const res = await request(app).post("/api/auth/register").send(body);
  expect(res.status).toBe(201);
  await settleEmail();
  return mail.token();
}

describe("the confirmation email", () => {
  it("goes out once when someone signs up with a password", async () => {
    const mail = useFakeMailer();

    await request(app).post("/api/auth/register").send(body);
    await settleEmail();

    expect(mail.sent).toHaveLength(1);
    expect(mail.last()?.to).toBe("nadia@example.com");
    // Arabic, and an Arabic link: no language header came with the request,
    // and Arabic is what the server falls back to.
    expect(mail.last()?.subject).toBe(confirmEmailSubject("ar"));
    expect(mail.link().startsWith(`${env.CLIENT_ORIGIN}/ar/verify-email?token=`)).toBe(true);
    // Both parts, always: a client that shows the text one must have something
    // to show.
    expect(mail.last()?.text).toContain(mail.link());
    expect(mail.last()?.html).toContain("أكد الإيميل");
  });

  it("stores only the hash of the token it sent", async () => {
    const mail = useFakeMailer();
    const token = await registerAndGetToken(mail);

    const row = await prisma.emailToken.findFirstOrThrow();
    expect(row.tokenHash).toBe(hashEmailToken(token));
    expect(row.tokenHash).not.toBe(token);
    expect(row.purpose).toBe("VERIFY_EMAIL");
    expect(row.usedAt).toBeNull();

    // Roughly 24 hours, allowing for the time the request took.
    const ttl = row.expiresAt.getTime() - row.createdAt.getTime();
    expect(Math.abs(ttl - VERIFY_EMAIL_TTL_MS)).toBeLessThan(5_000);
  });

  it("sends nothing when the account comes from Google", async () => {
    const mail = useFakeMailer();
    setGoogleVerifier(fakeGoogleVerifier({ sub: "google-1", email: "amira@example.com" }));

    const res = await request(app).post("/api/auth/google").send({ credential: "token" });
    await settleEmail();

    expect(res.status).toBe(200);
    expect(userOf(res).emailVerified).toBe(true);
    expect(mail.sent).toEqual([]);
    expect(await prisma.emailToken.count()).toBe(0);
  });

  it("does not fail the sign-up when the mail server does", async () => {
    const mail = useFakeMailer({ failWith: "550 mailbox unavailable" });
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const res = await request(app).post("/api/auth/register").send(body);
    await settleEmail();

    expect(res.status).toBe(201);
    expect(await prisma.user.count()).toBe(1);
    // The token is still there: the message may yet arrive on a retry, and
    // "resend" has to have something to invalidate.
    expect(await liveTokenCount(userOf(res).id, "VERIFY_EMAIL")).toBe(1);

    // Logged, with the address masked.
    const lines = logged.mock.calls.map((call) => call.join(" ")).join("\n");
    expect(lines).toContain("n***@example.com");
    expect(lines).not.toContain("nadia@example.com");
    expect(mail.sent).toHaveLength(1);
  });

  it("keeps the token and the credentials out of the log and the audit trail", async () => {
    const mail = useFakeMailer();
    const logged = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const failed = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const token = await registerAndGetToken(mail);

    const printed = [...logged.mock.calls, ...failed.mock.calls]
      .map((call) => call.map(String).join(" "))
      .join("\n");
    expect(printed).not.toContain(token);

    const audit = await prisma.auditLog.findMany();
    const asText = JSON.stringify(audit);
    expect(asText).not.toContain(token);
    expect(asText).not.toContain(hashEmailToken(token));
    expect(asText).not.toContain(VALID_PASSWORD);

    for (const secret of [env.SMTP_PASS, env.SMTP_USER, env.SMTP_HOST]) {
      if (secret === undefined) continue;
      expect(printed).not.toContain(secret);
      expect(asText).not.toContain(secret);
    }
  });
});

describe("POST /api/auth/verify-email", () => {
  it("confirms the address and says which one", async () => {
    const mail = useFakeMailer();
    const token = await registerAndGetToken(mail);

    const res = await request(app).post("/api/auth/verify-email").send({ token });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, email: "nadia@example.com" });

    const user = await prisma.user.findUniqueOrThrow({ where: { email: body.email } });
    expect(user.emailVerifiedAt).not.toBeNull();

    const row = await prisma.emailToken.findFirstOrThrow();
    expect(row.usedAt).not.toBeNull();

    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { action: "auth.email_verified" },
    });
    expect(entry.targetId).toBe(user.id);
  });

  it("works with no session at all", async () => {
    const mail = useFakeMailer();
    const token = await registerAndGetToken(mail);

    // No cookies: the link was opened in another browser, which is the usual
    // case when someone signs up on a laptop and reads mail on a phone.
    const res = await request(app)
      .post("/api/auth/verify-email")
      .set("Cookie", "")
      .send({ token });

    expect(res.status).toBe(200);
  });

  it("shows up in /me straight away", async () => {
    const mail = useFakeMailer();
    const signUp = await request(app).post("/api/auth/register").send(body);
    await settleEmail();
    const at = cookieValue(signUp, "at");

    const before = await request(app).get("/api/auth/me").set("Cookie", cookieHeader({ at }));
    expect(userOf(before).emailVerified).toBe(false);

    await request(app).post("/api/auth/verify-email").send({ token: mail.token() });

    const after = await request(app).get("/api/auth/me").set("Cookie", cookieHeader({ at }));
    expect(userOf(after).emailVerified).toBe(true);
  });

  it("refuses a second use of the same link", async () => {
    const mail = useFakeMailer();
    const token = await registerAndGetToken(mail);

    await request(app).post("/api/auth/verify-email").send({ token });
    const again = await request(app).post("/api/auth/verify-email").send({ token });

    expect(again.status).toBe(400);
    expect(errorOf(again).code).toBe("TOKEN_INVALID");
  });

  it("refuses an expired link", async () => {
    const mail = useFakeMailer();
    const token = await registerAndGetToken(mail);

    await prisma.emailToken.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const res = await request(app).post("/api/auth/verify-email").send({ token });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("TOKEN_INVALID");
    const user = await prisma.user.findUniqueOrThrow({ where: { email: body.email } });
    expect(user.emailVerifiedAt).toBeNull();
  });

  it("refuses a token nobody issued", async () => {
    const res = await request(app)
      .post("/api/auth/verify-email")
      .send({ token: "a".repeat(43) });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("TOKEN_INVALID");
  });

  it("answers the same for used, expired and forged", async () => {
    const mail = useFakeMailer();
    const token = await registerAndGetToken(mail);
    await request(app).post("/api/auth/verify-email").send({ token });

    const used = await request(app).post("/api/auth/verify-email").send({ token });
    const forged = await request(app).post("/api/auth/verify-email").send({ token: "nope" });

    expect(used.status).toBe(forged.status);
    expect(errorOf(used)).toEqual(errorOf(forged));
  });

  it("will not let a reset link confirm an address", async () => {
    const mail = useFakeMailer();
    const user = await createUser({ email: "sara@example.com" });

    await request(app).post("/api/auth/forgot-password").send({ email: user.email });
    await settleEmail();

    const res = await request(app).post("/api/auth/verify-email").send({ token: mail.token() });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("TOKEN_INVALID");
  });

  it("answers 200 for an address that is already confirmed", async () => {
    const mail = useFakeMailer();
    const token = await registerAndGetToken(mail);

    await prisma.user.updateMany({ data: { emailVerifiedAt: new Date("2026-01-01") } });

    const res = await request(app).post("/api/auth/verify-email").send({ token });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, email: "nadia@example.com" });
    // Left as it was, rather than re-stamped with today.
    const user = await prisma.user.findUniqueOrThrow({ where: { email: body.email } });
    expect(user.emailVerifiedAt?.getFullYear()).toBe(2026);
  });

  it("rejects a body with no token", async () => {
    const res = await request(app).post("/api/auth/verify-email").send({});
    expect(res.status).toBe(422);
  });
});

describe("POST /api/auth/resend-verification", () => {
  /** Signs up and returns the access cookie, with the first email cleared. */
  async function signedUp(mail: ReturnType<typeof useFakeMailer>): Promise<string> {
    const res = await request(app).post("/api/auth/register").send(body);
    await settleEmail();
    mail.sent.length = 0;
    return cookieValue(res, "at") ?? "";
  }

  it("sends another link and invalidates the first", async () => {
    const mail = useFakeMailer();
    const first = await request(app).post("/api/auth/register").send(body);
    await settleEmail();
    const firstToken = mail.token();
    const at = cookieValue(first, "at");

    const res = await request(app)
      .post("/api/auth/resend-verification")
      .set("Cookie", cookieHeader({ at }))
      .send();
    await settleEmail();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(mail.sent).toHaveLength(2);

    const secondToken = mail.token();
    expect(secondToken).not.toBe(firstToken);

    // One live token, and it is the new one.
    const user = await prisma.user.findUniqueOrThrow({ where: { email: body.email } });
    expect(await liveTokenCount(user.id, "VERIFY_EMAIL")).toBe(1);

    const stale = await request(app).post("/api/auth/verify-email").send({ token: firstToken });
    expect(stale.status).toBe(400);

    const fresh = await request(app).post("/api/auth/verify-email").send({ token: secondToken });
    expect(fresh.status).toBe(200);
  });

  it("sends nothing to an address that is already confirmed", async () => {
    const mail = useFakeMailer();
    const at = await signedUp(mail);
    await prisma.user.updateMany({ data: { emailVerifiedAt: new Date() } });

    const res = await request(app)
      .post("/api/auth/resend-verification")
      .set("Cookie", cookieHeader({ at }))
      .send();
    await settleEmail();

    // The same 200, and no message.
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(mail.sent).toEqual([]);
  });

  it("needs a session", async () => {
    const res = await request(app).post("/api/auth/resend-verification").send();

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("UNAUTHENTICATED");
  });

  it("stops after three in an hour", async () => {
    const mail = useFakeMailer();
    const at = await signedUp(mail);
    const { limit } = RATE_LIMITS.resendVerificationPerUser;

    for (let attempt = 0; attempt < limit; attempt += 1) {
      const res = await request(app)
        .post("/api/auth/resend-verification")
        .set("Cookie", cookieHeader({ at }))
        .send();
      expect(res.status).toBe(200);
    }

    const blocked = await request(app)
      .post("/api/auth/resend-verification")
      .set("Cookie", cookieHeader({ at }))
      .send();
    await settleEmail();

    expect(blocked.status).toBe(429);
    expect(errorOf(blocked).code).toBe("RATE_LIMITED");
    expect(mail.sent).toHaveLength(limit);
  });

  it("counts per account, not per address", async () => {
    const mail = useFakeMailer();
    const at = await signedUp(mail);
    const { limit } = RATE_LIMITS.resendVerificationPerUser;

    for (let attempt = 0; attempt <= limit; attempt += 1) {
      await request(app)
        .post("/api/auth/resend-verification")
        .set("Cookie", cookieHeader({ at }))
        .send();
    }
    await settleEmail();

    // A second student on the same connection still gets theirs.
    const other = await request(app)
      .post("/api/auth/register")
      .send({ ...body, email: "other@example.com" });
    await settleEmail();
    mail.sent.length = 0;

    const res = await request(app)
      .post("/api/auth/resend-verification")
      .set("Cookie", cookieHeader({ at: cookieValue(other, "at") }))
      .send();
    await settleEmail();

    expect(res.status).toBe(200);
    expect(mail.to("other@example.com")).toHaveLength(1);
  });
});
