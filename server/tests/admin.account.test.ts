import { SessionKind } from "@prisma/client";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { verifyPassword } from "../src/lib/auth/password.js";
import { open } from "../src/lib/secret-box.js";
import { currentTotpCode } from "../src/lib/auth/totp.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  ADMIN_PASSWORD,
  activeAdminSessionCount,
  adminCookies,
  clearFakeMailer,
  createSession,
  errorOf,
  type OwnerAccount,
  resetDatabase,
  settleEmail,
  setUpOwner,
  signInAdmin,
  totpCode,
  useFakeMailer,
} from "./setup/helpers.js";
import { wordsFor } from "../src/lib/mail/mail-words.js";

/*
 * The owner's notices are Arabic now — the new design, which the owner
 * reads. Named through `wordsFor` rather than retyped here, so the sentence
 * lives in one file and a reworded notice is a change in one place.
 */
const OWNER_WORDS = wordsFor("ar");

const NEW_PASSWORD = "a replacement dashboard password";

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
});

/** A signed-in owner, and a code the replay guard will still accept. */
async function signedIn(): Promise<{ owner: OwnerAccount; cookies: string }> {
  const owner = await setUpOwner();
  const cookies = await adminCookies(owner);
  // Signing in spent a step; clear it so the next code in this test is not
  // refused as a replay of the one that got us in.
  await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });
  return { owner, cookies };
}

describe("the account overview", () => {
  it("says what state the credentials are in, and nothing secret", async () => {
    const { cookies, owner } = await signedIn();

    const res = await request(app).get("/api/admin/account").set("Cookie", cookies);

    expect(res.status).toBe(200);
    const body = res.body as {
      name: string;
      email: string;
      passwordChangedAt: string | null;
      totpEnabledAt: string | null;
      recoveryCodesLeft: number;
    };
    expect(body.name).toBe(owner.user.name);
    expect(body.email).toBe(owner.user.email);
    expect(Date.parse(body.passwordChangedAt ?? "")).toBeGreaterThan(0);
    expect(Date.parse(body.totpEnabledAt ?? "")).toBeGreaterThan(0);
    expect(body.recoveryCodesLeft).toBe(10);
    expect(Object.keys(body).sort()).toEqual([
      "email",
      "name",
      "passwordChangedAt",
      "recoveryCodesLeft",
      "totpEnabledAt",
    ]);
    const json = JSON.stringify(res.body);
    expect(json).not.toContain(owner.secret);
    expect(json).not.toContain(owner.recoveryCodes[0]);
  });
});

describe("changing the password", () => {
  it("needs a code", async () => {
    const { cookies } = await signedIn();

    const res = await request(app)
      .post("/api/admin/account/password")
      .set("Cookie", cookies)
      .send({ currentPassword: ADMIN_PASSWORD, newPassword: NEW_PASSWORD, code: "000000" });

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("INVALID_CODE");
  });

  it("needs the current password, and changes nothing without it", async () => {
    const { owner, cookies } = await signedIn();

    const res = await request(app)
      .post("/api/admin/account/password")
      .set("Cookie", cookies)
      .send({
        currentPassword: "not the current password",
        newPassword: NEW_PASSWORD,
        code: totpCode(owner.secret),
      });

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("INVALID_CREDENTIALS");
    const user = await prisma.user.findUniqueOrThrow({ where: { id: owner.user.id } });
    expect(await verifyPassword(user.passwordHash ?? "", ADMIN_PASSWORD)).toBe(true);
  });

  it("refuses a new password under twelve characters", async () => {
    const { owner, cookies } = await signedIn();

    const res = await request(app)
      .post("/api/admin/account/password")
      .set("Cookie", cookies)
      .send({
        currentPassword: ADMIN_PASSWORD,
        newPassword: "eleven-char",
        code: totpCode(owner.secret),
      });

    expect(res.status).toBe(422);
  });

  it("changes it, and the old one stops working", async () => {
    const { owner, cookies } = await signedIn();

    const res = await request(app)
      .post("/api/admin/account/password")
      .set("Cookie", cookies)
      .send({
        currentPassword: ADMIN_PASSWORD,
        newPassword: NEW_PASSWORD,
        code: totpCode(owner.secret),
      });

    expect(res.status).toBe(200);

    const old = await request(app)
      .post("/api/admin/auth/login")
      .send({ email: owner.user.email, password: ADMIN_PASSWORD });
    expect(old.status).toBe(401);

    const fresh = await request(app)
      .post("/api/admin/auth/login")
      .send({ email: owner.user.email, password: NEW_PASSWORD });
    expect(fresh.status).toBe(200);
  });

  it("signs every other dashboard session out, and keeps this one", async () => {
    const { owner, cookies } = await signedIn();
    // A second dashboard session, on another device.
    await prisma.session.create({
      data: {
        userId: owner.user.id,
        kind: SessionKind.ADMIN,
        deviceId: "other-device",
        deviceLabel: "Safari on iPhone",
        refreshTokenHash: `hash-${Math.random()}`,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });
    expect(await activeAdminSessionCount(owner.user.id)).toBe(2);

    const res = await request(app)
      .post("/api/admin/account/password")
      .set("Cookie", cookies)
      .send({
        currentPassword: ADMIN_PASSWORD,
        newPassword: NEW_PASSWORD,
        code: totpCode(owner.secret),
      });

    expect(res.body).toMatchObject({ ok: true, revokedSessions: 1 });
    expect(await activeAdminSessionCount(owner.user.id)).toBe(1);
    // The session that did it is still usable.
    const after = await request(app).get("/api/admin/account").set("Cookie", cookies);
    expect(after.status).toBe(200);
  });

  it("writes to the owner, without blocking the change if the mail fails", async () => {
    const mail = useFakeMailer({ failWith: "550 mailbox unavailable" });
    const { owner, cookies } = await signedIn();

    const res = await request(app)
      .post("/api/admin/account/password")
      .set("Cookie", cookies)
      .send({
        currentPassword: ADMIN_PASSWORD,
        newPassword: NEW_PASSWORD,
        code: totpCode(owner.secret),
      });
    await settleEmail();

    expect(res.status).toBe(200);
    expect(mail.last()?.subject).toBe(OWNER_WORDS.passwordChanged.subject);
    expect(mail.last()?.to).toBe(owner.user.email);
    expect(JSON.stringify(mail.sent)).not.toContain(NEW_PASSWORD);
  });

  it("takes a recovery code in place of the app", async () => {
    const { owner, cookies } = await signedIn();

    const res = await request(app)
      .post("/api/admin/account/password")
      .set("Cookie", cookies)
      .send({
        currentPassword: ADMIN_PASSWORD,
        newPassword: NEW_PASSWORD,
        code: owner.recoveryCodes[0] ?? "",
      });

    expect(res.status).toBe(200);
    // And it is spent.
    const left = await request(app).get("/api/admin/account").set("Cookie", cookies);
    expect(left.body).toMatchObject({ recoveryCodesLeft: 9 });
  });
});

describe("new recovery codes", () => {
  it("replaces the ten, and the old ones stop working", async () => {
    const { owner, cookies } = await signedIn();

    const res = await request(app)
      .post("/api/admin/account/recovery-codes")
      .set("Cookie", cookies)
      .send({ code: totpCode(owner.secret) });

    expect(res.status).toBe(200);
    const { recoveryCodes } = res.body as { recoveryCodes: string[] };
    expect(recoveryCodes).toHaveLength(10);
    expect(recoveryCodes).not.toContain(owner.recoveryCodes[0]);

    // An old code is now worth nothing at the sign-in door.
    const old = await signInAdmin(owner, { code: owner.recoveryCodes[0] ?? "" });
    expect(old.verify.status).toBe(401);

    // And a new one works.
    const fresh = await signInAdmin(owner, { code: recoveryCodes[0] ?? "" });
    expect(fresh.verify.status).toBe(200);
  });

  it("needs a code of its own", async () => {
    const { cookies } = await signedIn();

    const res = await request(app)
      .post("/api/admin/account/recovery-codes")
      .set("Cookie", cookies)
      .send({ code: "000000" });

    expect(res.status).toBe(401);
  });

  it("keeps only hashes", async () => {
    const { owner, cookies } = await signedIn();

    const res = await request(app)
      .post("/api/admin/account/recovery-codes")
      .set("Cookie", cookies)
      .send({ code: totpCode(owner.secret) });

    const { recoveryCodes } = res.body as { recoveryCodes: string[] };
    const rows = await prisma.recoveryCode.findMany({ where: { userId: owner.user.id } });
    for (const row of rows) expect(recoveryCodes).not.toContain(row.codeHash);
  });
});

describe("moving to a new phone", () => {
  it("needs the password and a code", async () => {
    const { owner, cookies } = await signedIn();

    const noPassword = await request(app)
      .post("/api/admin/account/totp/start")
      .set("Cookie", cookies)
      .send({ password: "wrong password here", code: totpCode(owner.secret) });
    expect(noPassword.status).toBe(401);
    expect(errorOf(noPassword).code).toBe("INVALID_CREDENTIALS");

    const noCode = await request(app)
      .post("/api/admin/account/totp/start")
      .set("Cookie", cookies)
      .send({ password: ADMIN_PASSWORD, code: "000000" });
    expect(noCode.status).toBe(401);
    expect(errorOf(noCode).code).toBe("INVALID_CODE");
  });

  it("counts the code before it looks at the password", async () => {
    const { cookies } = await signedIn();

    // Both wrong. Whichever is checked first decides what the caller learns
    // and, far more importantly, whether the attempt was counted: a session
    // that can guess passwords without ever spending one of the five is a
    // session that can guess passwords all day.
    const res = await request(app)
      .post("/api/admin/account/totp/start")
      .set("Cookie", cookies)
      .send({ password: "not the password", code: "000000" });

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("INVALID_CODE");
  });

  it("locks after five wrong tries even when the password is wrong too", async () => {
    const { cookies } = await signedIn();

    const attempt = (code: string) =>
      request(app)
        .post("/api/admin/account/totp/start")
        .set("Cookie", cookies)
        .send({ password: "not the password", code });

    for (const code of ["000000", "000001", "000002", "000003"]) {
      expect((await attempt(code)).status).toBe(401);
    }

    const fifth = await attempt("000004");
    expect(fifth.status).toBe(429);
    expect(errorOf(fifth).code).toBe("CODE_LOCKED");
  });

  it("takes the new app's first code even inside the same half-minute", async () => {
    const { owner, cookies } = await signedIn();

    const started = await request(app)
      .post("/api/admin/account/totp/start")
      .set("Cookie", cookies)
      .send({ password: ADMIN_PASSWORD, code: totpCode(owner.secret) });
    expect(started.status).toBe(200);
    const { secret: newSecret } = started.body as { secret: string };

    // Deliberately no clearing of lastUsedStep. The step above was spent by
    // the OLD secret, and someone who scans quickly has the new app showing
    // its first code inside that same window. Generating the new code at
    // exactly that step is what makes this test say what it means, whichever
    // side of a boundary the clock happens to fall on.
    const spent = await prisma.adminTwoFactor.findUniqueOrThrow({
      where: { userId: owner.user.id },
    });
    const step = spent.lastUsedStep ?? 0;
    const code = totpCode(newSecret, step * 30_000 + 15_000);

    const confirmed = await request(app)
      .post("/api/admin/account/totp/confirm")
      .set("Cookie", cookies)
      .send({ code });

    expect(confirmed.status).toBe(200);
    const row = await prisma.adminTwoFactor.findUniqueOrThrow({
      where: { userId: owner.user.id },
    });
    expect(open(row.secretEncrypted ?? "")).toBe(newSecret);

    // And that code is still spent: it moved the phone, it does not also
    // sign anyone in.
    const replay = await signInAdmin({ ...owner, secret: newSecret }, { code });
    expect(replay.verify.status).toBe(401);
  });

  it("leaves the old app working until the new one is confirmed", async () => {
    const { owner, cookies } = await signedIn();

    const started = await request(app)
      .post("/api/admin/account/totp/start")
      .set("Cookie", cookies)
      .send({ password: ADMIN_PASSWORD, code: totpCode(owner.secret) });

    expect(started.status).toBe(200);
    const { secret: newSecret } = started.body as { secret: string };
    expect(newSecret).not.toBe(owner.secret);

    // The live secret has not changed, and the old app still signs in.
    const row = await prisma.adminTwoFactor.findUniqueOrThrow({
      where: { userId: owner.user.id },
    });
    expect(open(row.secretEncrypted ?? "")).toBe(owner.secret);
    expect(open(row.pendingSecretEncrypted ?? "")).toBe(newSecret);

    await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });
    const stillWorks = await signInAdmin(owner);
    expect(stillWorks.verify.status).toBe(200);
  });

  it("swaps the secret when the new app proves it has it", async () => {
    const { owner, cookies } = await signedIn();

    const started = await request(app)
      .post("/api/admin/account/totp/start")
      .set("Cookie", cookies)
      .send({ password: ADMIN_PASSWORD, code: totpCode(owner.secret) });
    const { secret: newSecret } = started.body as { secret: string };

    await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });
    const confirmed = await request(app)
      .post("/api/admin/account/totp/confirm")
      .set("Cookie", cookies)
      .send({ code: currentTotpCode(newSecret) });

    expect(confirmed.status).toBe(200);
    const row = await prisma.adminTwoFactor.findUniqueOrThrow({
      where: { userId: owner.user.id },
    });
    expect(open(row.secretEncrypted ?? "")).toBe(newSecret);
    expect(row.pendingSecretEncrypted).toBeNull();

    // The old phone is now the one that does not work.
    await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });
    const oldPhone = await signInAdmin(owner);
    expect(oldPhone.verify.status).toBe(401);
  });

  it("refuses a code from the old app at the confirm step", async () => {
    const { owner, cookies } = await signedIn();

    await request(app)
      .post("/api/admin/account/totp/start")
      .set("Cookie", cookies)
      .send({ password: ADMIN_PASSWORD, code: totpCode(owner.secret) });

    await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });
    const res = await request(app)
      .post("/api/admin/account/totp/confirm")
      .set("Cookie", cookies)
      .send({ code: totpCode(owner.secret) });

    expect(res.status).toBe(401);
    const row = await prisma.adminTwoFactor.findUniqueOrThrow({
      where: { userId: owner.user.id },
    });
    expect(open(row.secretEncrypted ?? "")).toBe(owner.secret);
  });

  it("refuses to confirm what was never started", async () => {
    const { cookies } = await signedIn();

    const res = await request(app)
      .post("/api/admin/account/totp/confirm")
      .set("Cookie", cookies)
      .send({ code: "000000" });

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("NO_PENDING_TOTP");
  });

  it("leaves the recovery codes alone", async () => {
    const { owner, cookies } = await signedIn();

    const started = await request(app)
      .post("/api/admin/account/totp/start")
      .set("Cookie", cookies)
      .send({ password: ADMIN_PASSWORD, code: totpCode(owner.secret) });
    const { secret: newSecret } = started.body as { secret: string };

    await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });
    await request(app)
      .post("/api/admin/account/totp/confirm")
      .set("Cookie", cookies)
      .send({ code: currentTotpCode(newSecret) });

    // Swapping phones must not quietly invalidate the way back in.
    const res = await request(app).get("/api/admin/account").set("Cookie", cookies);
    expect(res.body).toMatchObject({ recoveryCodesLeft: 10 });
  });
});

describe("the sessions screen", () => {
  it("lists the dashboard sessions and marks this one", async () => {
    const { owner, cookies } = await signedIn();
    await prisma.session.create({
      data: {
        userId: owner.user.id,
        kind: SessionKind.ADMIN,
        deviceId: "other-device",
        deviceLabel: "Safari on iPhone",
        refreshTokenHash: `hash-${Math.random()}`,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });

    const res = await request(app).get("/api/admin/account/sessions").set("Cookie", cookies);

    expect(res.status).toBe(200);
    const { sessions } = res.body as { sessions: { isCurrent: boolean; device: string }[] };
    expect(sessions).toHaveLength(2);
    expect(sessions.filter((session) => session.isCurrent)).toHaveLength(1);
    expect(sessions.map((session) => session.device)).toContain("Safari on iPhone");
  });

  it("never returns a token value", async () => {
    const { owner, cookies } = await signedIn();
    const session = await prisma.session.findFirstOrThrow({
      where: { userId: owner.user.id, kind: SessionKind.ADMIN },
    });

    const res = await request(app).get("/api/admin/account/sessions").set("Cookie", cookies);

    const body = JSON.stringify(res.body);
    expect(body).not.toContain(session.refreshTokenHash);
    expect(body).not.toContain("refreshToken");
  });

  it("does not list the owner's student sessions", async () => {
    const { owner, cookies } = await signedIn();
    await createSession(owner.user.id, "a-student-device");

    const res = await request(app).get("/api/admin/account/sessions").set("Cookie", cookies);

    const { sessions } = res.body as { sessions: unknown[] };
    expect(sessions).toHaveLength(1);
  });

  it("revokes one other session", async () => {
    const { owner, cookies } = await signedIn();
    const other = await prisma.session.create({
      data: {
        userId: owner.user.id,
        kind: SessionKind.ADMIN,
        deviceId: "other-device",
        deviceLabel: "Safari on iPhone",
        refreshTokenHash: `hash-${Math.random()}`,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });

    const res = await request(app)
      .delete(`/api/admin/account/sessions/${other.id}`)
      .set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect(await activeAdminSessionCount(owner.user.id)).toBe(1);
  });

  it("refuses to revoke the session doing the asking", async () => {
    const { cookies } = await signedIn();
    const sessions = await request(app)
      .get("/api/admin/account/sessions")
      .set("Cookie", cookies);
    const current = (sessions.body as { sessions: { id: string; isCurrent: boolean }[] }).sessions
      .find((session) => session.isCurrent)?.id;

    const res = await request(app)
      .delete(`/api/admin/account/sessions/${current ?? ""}`)
      .set("Cookie", cookies);

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("CANNOT_REVOKE_CURRENT");
  });

  it("answers 404 for a session that is not the owner's", async () => {
    const { cookies } = await signedIn();
    const stranger = await setUpOwner({ email: "someone-else@example.com" });
    const theirs = await createSession(stranger.user.id, "their-device");

    const res = await request(app)
      .delete(`/api/admin/account/sessions/${theirs.id}`)
      .set("Cookie", cookies);

    expect(res.status).toBe(404);
  });

  it("revokes all the others at once", async () => {
    const { owner, cookies } = await signedIn();
    for (const device of ["phone", "tablet"]) {
      await prisma.session.create({
        data: {
          userId: owner.user.id,
          kind: SessionKind.ADMIN,
          deviceId: device,
          deviceLabel: device,
          refreshTokenHash: `hash-${device}-${Math.random()}`,
          expiresAt: new Date(Date.now() + 1000 * 60 * 60),
        },
      });
    }

    const res = await request(app)
      .post("/api/admin/account/sessions/revoke-others")
      .set("Cookie", cookies);

    expect(res.body).toMatchObject({ ok: true, revokedSessions: 2 });
    expect(await activeAdminSessionCount(owner.user.id)).toBe(1);
    expect((await request(app).get("/api/admin/account").set("Cookie", cookies)).status).toBe(200);
  });
});
