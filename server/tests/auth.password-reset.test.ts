import argon2 from "argon2";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { RESET_PASSWORD_TTL_MS } from "../src/lib/auth/email-tokens.js";
import { RATE_LIMITS, resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  clearFakeMailer,
  cookieAttributes,
  cookieHeader,
  cookieValue,
  createSession,
  createUser,
  errorOf,
  type FakeMailer,
  liveTokenCount,
  resetDatabase,
  settleEmail,
  useFakeMailer,
  userOf,
  VALID_PASSWORD,
} from "./setup/helpers.js";
import { resetPasswordSubject } from "../src/lib/mail/mail-templates.js";

const NEW_PASSWORD = "a brand new passphrase";

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
});

/** Asks for a reset and returns the token that was emailed. */
async function requestReset(mail: FakeMailer, email: string): Promise<string> {
  const res = await request(app).post("/api/auth/forgot-password").send({ email });
  expect(res.status).toBe(200);
  await settleEmail();
  return mail.token();
}

describe("POST /api/auth/forgot-password", () => {
  it("answers the same for an address it knows and one it does not", async () => {
    const mail = useFakeMailer();
    await createUser({ email: "sara@example.com" });

    const known = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "sara@example.com" });
    const unknown = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "nobody@example.com" });
    await settleEmail();

    expect(known.status).toBe(200);
    expect(known.body).toEqual({ ok: true });
    expect(unknown.status).toBe(known.status);
    expect(unknown.body).toEqual(known.body);

    // Only one of them was written to.
    expect(mail.sent).toHaveLength(1);
    expect(mail.last()?.to).toBe("sara@example.com");
    expect(mail.last()?.subject).toBe(resetPasswordSubject("ar"));
    expect(mail.link().startsWith(`${env.CLIENT_ORIGIN}/ar/reset-password?token=`)).toBe(true);
  });

  it("answers before it has done any of the work, so every address costs the same", async () => {
    const mail = useFakeMailer();
    const user = await createUser({ email: "sara@example.com" });

    const res = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: user.email });

    // The 200 is out and nothing has been written yet: the token and the
    // message are produced afterwards, which is what makes a known address
    // indistinguishable from an unknown one by the clock.
    expect(res.status).toBe(200);
    expect(await prisma.emailToken.count()).toBe(0);
    expect(mail.sent).toEqual([]);

    await settleEmail();
    expect(await liveTokenCount(user.id, "RESET_PASSWORD")).toBe(1);
  });

  it("sends one to a Google-only account, so they can set a first password", async () => {
    const mail = useFakeMailer();
    await createUser({
      email: "amira@example.com",
      password: null,
      googleSub: "google-1",
      emailVerified: true,
    });

    const res = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "amira@example.com" });
    await settleEmail();

    expect(res.status).toBe(200);
    expect(mail.to("amira@example.com")).toHaveLength(1);
  });

  it("sends nothing to a suspended account, and says nothing about it", async () => {
    const mail = useFakeMailer();
    await createUser({ email: "banned@example.com", status: "SUSPENDED" });

    const res = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "banned@example.com" });
    await settleEmail();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(mail.sent).toEqual([]);
    expect(await prisma.emailToken.count()).toBe(0);
  });

  it("sends nothing to the owner, and says nothing about it", async () => {
    const mail = useFakeMailer();
    await createUser({ email: "owner@example.com", role: "OWNER" });

    const res = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "owner@example.com" });
    await settleEmail();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(mail.sent).toEqual([]);
  });

  it("gives the same answer to all five", async () => {
    const mail = useFakeMailer();
    await createUser({ email: "active@example.com" });
    await createUser({ email: "google@example.com", password: null, googleSub: "g1" });
    await createUser({ email: "suspended@example.com", status: "SUSPENDED" });
    await createUser({ email: "owner@example.com", role: "OWNER" });

    const answers = [];
    for (const email of [
      "active@example.com",
      "google@example.com",
      "suspended@example.com",
      "owner@example.com",
      "unknown@example.com",
    ]) {
      const res = await request(app).post("/api/auth/forgot-password").send({ email });
      answers.push({ status: res.status, body: res.body as unknown });
    }
    await settleEmail();

    expect(answers).toEqual(Array(5).fill({ status: 200, body: { ok: true } }));
    // And only the two that should have.
    expect(mail.sent.map((message) => message.to).sort()).toEqual([
      "active@example.com",
      "google@example.com",
    ]);
  });

  it("matches the address whatever the casing", async () => {
    const mail = useFakeMailer();
    await createUser({ email: "sara@example.com" });

    await request(app).post("/api/auth/forgot-password").send({ email: " SARA@Example.com " });
    await settleEmail();

    expect(mail.to("sara@example.com")).toHaveLength(1);
  });

  it("invalidates the previous link each time a new one is asked for", async () => {
    const mail = useFakeMailer();
    const user = await createUser({ email: "sara@example.com" });

    const first = await requestReset(mail, user.email);
    const second = await requestReset(mail, user.email);

    expect(second).not.toBe(first);
    expect(await liveTokenCount(user.id, "RESET_PASSWORD")).toBe(1);

    const stale = await request(app)
      .post("/api/auth/reset-password")
      .send({ token: first, password: NEW_PASSWORD });
    expect(stale.status).toBe(400);
    expect(errorOf(stale).code).toBe("TOKEN_INVALID");

    const fresh = await request(app)
      .post("/api/auth/reset-password")
      .send({ token: second, password: NEW_PASSWORD });
    expect(fresh.status).toBe(200);
  });

  it("stops after five requests for one address", async () => {
    useFakeMailer();
    await createUser({ email: "hammered@example.com" });
    const { limit } = RATE_LIMITS.emailSendPerEmail;

    for (let attempt = 0; attempt < limit; attempt += 1) {
      const res = await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: "hammered@example.com" });
      expect(res.status).toBe(200);
    }

    const blocked = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "hammered@example.com" });

    expect(blocked.status).toBe(429);
    expect(errorOf(blocked).code).toBe("RATE_LIMITED");
  });

  it("lets a carrier's worth of different people ask from one address", async () => {
    useFakeMailer();
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const res = await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: `neighbour-${attempt}@example.com` });
      expect(res.status).toBe(200);
    }
  });

  it("rejects a body that is not an address", async () => {
    const res = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "not-an-email" });

    expect(res.status).toBe(422);
    expect(errorOf(res).code).toBe("VALIDATION_FAILED");
  });
});

describe("POST /api/auth/reset-password", () => {
  it("sets the new password, and the old one stops working", async () => {
    const mail = useFakeMailer();
    const user = await createUser({ email: "sara@example.com" });
    const token = await requestReset(mail, user.email);

    const res = await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: NEW_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await argon2.verify(stored.passwordHash ?? "", NEW_PASSWORD)).toBe(true);

    const old = await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: VALID_PASSWORD });
    expect(old.status).toBe(401);

    const fresh = await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: NEW_PASSWORD });
    expect(fresh.status).toBe(200);
  });

  it("does not sign anybody in", async () => {
    const mail = useFakeMailer();
    const user = await createUser({ email: "sara@example.com" });
    const token = await requestReset(mail, user.email);

    const res = await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: NEW_PASSWORD });

    // A link in an inbox is not a session. The cookies are cleared, not set.
    expect(cookieValue(res, "at")).toBeUndefined();
    expect(cookieValue(res, "rt")).toBeUndefined();
    expect(cookieAttributes(res, "at")).toEqual(expect.arrayContaining(["path=/"]));
    expect(cookieAttributes(res, "dc")).toEqual(
      expect.arrayContaining(["path=/api/auth/devices"]),
    );
  });

  it("revokes every session on every device", async () => {
    const mail = useFakeMailer();
    const user = await createUser({ email: "sara@example.com" });
    await createSession(user.id, "laptop");
    await createSession(user.id, "phone");

    const signedIn = await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: VALID_PASSWORD });
    expect(signedIn.status).toBe(409); // already on two devices

    const token = await requestReset(mail, user.email);
    await request(app).post("/api/auth/reset-password").send({ token, password: NEW_PASSWORD });

    const sessions = await prisma.session.findMany({ where: { userId: user.id } });
    expect(sessions).toHaveLength(2);
    for (const session of sessions) {
      expect(session.revokedAt).not.toBeNull();
      expect(session.revokeReason).toBe("password_reset");
    }
  });

  it("ends a session that was live when the reset happened", async () => {
    const mail = useFakeMailer();
    const signUp = await request(app)
      .post("/api/auth/register")
      .send({ email: "sara@example.com", password: VALID_PASSWORD });
    await settleEmail();
    const at = cookieValue(signUp, "at");
    mail.sent.length = 0;

    const token = await requestReset(mail, "sara@example.com");
    await request(app).post("/api/auth/reset-password").send({ token, password: NEW_PASSWORD });

    // The access token itself is still signed and unexpired; the session row
    // behind it is not, and that is what every request checks.
    const me = await request(app).get("/api/auth/me").set("Cookie", cookieHeader({ at }));
    expect(me.status).toBe(401);
  });

  it("confirms the address too, because they read the link we sent there", async () => {
    const mail = useFakeMailer();
    const user = await createUser({ email: "sara@example.com", emailVerified: false });
    expect(user.emailVerifiedAt).toBeNull();

    const token = await requestReset(mail, user.email);
    await request(app).post("/api/auth/reset-password").send({ token, password: NEW_PASSWORD });

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.emailVerifiedAt).not.toBeNull();
  });

  it("leaves an address that was already confirmed as it was", async () => {
    const mail = useFakeMailer();
    const user = await createUser({ email: "sara@example.com", emailVerified: true });
    const before = (await prisma.user.findUniqueOrThrow({ where: { id: user.id } }))
      .emailVerifiedAt;

    const token = await requestReset(mail, user.email);
    await request(app).post("/api/auth/reset-password").send({ token, password: NEW_PASSWORD });

    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.emailVerifiedAt?.getTime()).toBe(before?.getTime());
  });

  it("gives a Google-only account its first password", async () => {
    const mail = useFakeMailer();
    const user = await createUser({
      email: "amira@example.com",
      password: null,
      googleSub: "google-1",
      emailVerified: true,
    });

    const token = await requestReset(mail, user.email);
    const res = await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: NEW_PASSWORD });

    expect(res.status).toBe(200);

    const signedIn = await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: NEW_PASSWORD });
    expect(signedIn.status).toBe(200);
    expect(userOf(signedIn).email).toBe("amira@example.com");

    // Still linked to Google: setting a password is not unlinking.
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.googleSub).toBe("google-1");
  });

  it("writes one audit row, with no password or token in it", async () => {
    const mail = useFakeMailer();
    const user = await createUser({ email: "sara@example.com" });
    const token = await requestReset(mail, user.email);

    await request(app).post("/api/auth/reset-password").send({ token, password: NEW_PASSWORD });

    const entries = await prisma.auditLog.findMany({ where: { action: "auth.password_reset" } });
    expect(entries).toHaveLength(1);
    expect(entries[0]?.targetId).toBe(user.id);

    const asText = JSON.stringify(entries);
    expect(asText).not.toContain(NEW_PASSWORD);
    expect(asText).not.toContain(token);
  });

  it("refuses a link that has already been used", async () => {
    const mail = useFakeMailer();
    const user = await createUser({ email: "sara@example.com" });
    const token = await requestReset(mail, user.email);

    await request(app).post("/api/auth/reset-password").send({ token, password: NEW_PASSWORD });
    const again = await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: "yet another passphrase" });

    expect(again.status).toBe(400);
    expect(errorOf(again).code).toBe("TOKEN_INVALID");

    // And the second password was never set.
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(await argon2.verify(stored.passwordHash ?? "", NEW_PASSWORD)).toBe(true);
  });

  it("refuses an expired link", async () => {
    const mail = useFakeMailer();
    const user = await createUser({ email: "sara@example.com" });
    const token = await requestReset(mail, user.email);

    await prisma.emailToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });

    const res = await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: NEW_PASSWORD });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("TOKEN_INVALID");

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(await argon2.verify(stored.passwordHash ?? "", VALID_PASSWORD)).toBe(true);
  });

  it("expires in thirty minutes, not a day", async () => {
    const mail = useFakeMailer();
    const user = await createUser({ email: "sara@example.com" });
    await requestReset(mail, user.email);

    const row = await prisma.emailToken.findFirstOrThrow();
    const ttl = row.expiresAt.getTime() - row.createdAt.getTime();
    expect(Math.abs(ttl - RESET_PASSWORD_TTL_MS)).toBeLessThan(5_000);
  });

  it("refuses a confirmation link", async () => {
    const mail = useFakeMailer();
    await request(app)
      .post("/api/auth/register")
      .send({ email: "sara@example.com", password: VALID_PASSWORD });
    await settleEmail();

    const res = await request(app)
      .post("/api/auth/reset-password")
      .send({ token: mail.token(), password: NEW_PASSWORD });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("TOKEN_INVALID");
  });

  it("refuses a password that is too short, and changes nothing", async () => {
    const mail = useFakeMailer();
    const user = await createUser({ email: "sara@example.com" });
    const token = await requestReset(mail, user.email);

    const res = await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: "short" });

    expect(res.status).toBe(422);
    expect(errorOf(res).code).toBe("VALIDATION_FAILED");

    // The token is unspent, so the link still works with a long enough one.
    expect(await liveTokenCount(user.id, "RESET_PASSWORD")).toBe(1);
    const retry = await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: NEW_PASSWORD });
    expect(retry.status).toBe(200);
  });

  it("refuses a password over the ceiling", async () => {
    const mail = useFakeMailer();
    const user = await createUser({ email: "sara@example.com" });
    const token = await requestReset(mail, user.email);

    const res = await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: "x".repeat(129) });

    expect(res.status).toBe(422);
  });

  it("refuses a token nobody issued", async () => {
    const res = await request(app)
      .post("/api/auth/reset-password")
      .send({ token: "b".repeat(43), password: NEW_PASSWORD });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("TOKEN_INVALID");
  });

  it("refuses an owner's token, even if one somehow exists", async () => {
    const mail = useFakeMailer();
    const user = await createUser({ email: "sara@example.com" });
    const token = await requestReset(mail, user.email);

    // Promoted after the link was sent: the endpoint never issues one for an
    // owner, so this is the only way the row can exist.
    await prisma.user.update({ where: { id: user.id }, data: { role: "OWNER" } });

    const res = await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: NEW_PASSWORD });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("TOKEN_INVALID");
  });
});
