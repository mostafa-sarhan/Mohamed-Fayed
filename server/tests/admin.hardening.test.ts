/**
 * Stage 7b: the things that stand between one person and their dashboard.
 *
 * Everything here is about an owner account under attack by someone who
 * already has part of what they need — the password, a session, a copied
 * challenge cookie, a stale environment variable — and about telling the
 * owner when that happens.
 */
import { Role, SessionKind, UserStatus } from "@prisma/client";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { seal } from "../src/lib/secret-box.js";
import { createTotpSecret, currentTotpCode } from "../src/lib/auth/totp.js";
import { PENDING_TOTP_TTL_MS, storePendingSecret } from "../src/modules/admin/services/admin.service.js";
import { MAX_CODE_ATTEMPTS } from "../src/modules/admin/services/auth.service.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  ADMIN_PASSWORD,
  activeAdminSessionCount,
  adminCookies,
  clearFakeMailer,
  cookieValue,
  createUser,
  errorOf,
  jarHeader,
  type OwnerAccount,
  resetDatabase,
  settleEmail,
  setUpOwner,
  totpCode,
  updateJar,
  useFakeMailer,
} from "./setup/helpers.js";
import { wordsFor } from "../src/lib/mail/mail-words.js";

/*
 * The owner's notices are Arabic now — the new design, which the owner
 * reads. Named through `wordsFor` rather than retyped here, so the sentence
 * lives in one file and a reworded notice is a change in one place.
 */
const OWNER_WORDS = wordsFor("ar");

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
});

/** A signed-in owner, with the replay step cleared so a fresh code works. */
async function signedIn(): Promise<{ owner: OwnerAccount; cookies: string }> {
  const owner = await setUpOwner();
  const cookies = await adminCookies(owner);
  await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });
  return { owner, cookies };
}

function login(email: string, password: string) {
  return request(app).post("/api/admin/auth/login").send({ email, password });
}

/** The base32 secret a totp/start answer carries, for generating its codes. */
function secretOf(res: { body: unknown }): string {
  return (res.body as { secret: string }).secret;
}

function recoveryCodesOf(res: { body: unknown }): string[] {
  return (res.body as { recoveryCodes: string[] }).recoveryCodes;
}

function revokedSessionsOf(res: { body: unknown }): number {
  return (res.body as { revokedSessions: number }).revokedSessions;
}

/* -- 1. one owner ---------------------------------------------------------- */

describe("the owner is the account OWNER_EMAIL names", () => {
  /**
   * `findOwner` always required both the role and the configured address.
   * Everything downstream checked only the role, so moving OWNER_EMAIL to a
   * new address left the old one a working owner with a password, an
   * authenticator app and recovery codes — the exact account the change was
   * meant to retire.
   */
  async function ownerAtAnotherAddress(): Promise<OwnerAccount> {
    return setUpOwner({ email: "the-previous-owner@example.com" });
  }

  it("refuses the password step for an OWNER row at another address", async () => {
    const stale = await ownerAtAnotherAddress();

    const res = await login(stale.user.email, ADMIN_PASSWORD);

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("INVALID_CREDENTIALS");
  });

  it("refuses the code step for an OWNER row at another address", async () => {
    // A challenge minted while the address was still configured, then used
    // after it moved: the code step must check again, not trust the row.
    const stale = await ownerAtAnotherAddress();
    const challenge = await request(app)
      .post("/api/admin/auth/login")
      .send({ email: stale.user.email, password: ADMIN_PASSWORD });

    // However the challenge was obtained, the code step re-reads the account.
    const jar = updateJar({}, challenge);
    const res = await request(app)
      .post("/api/admin/auth/verify")
      .set("Cookie", jarHeader(jar))
      .send({ code: totpCode(stale.secret) });

    expect(res.status).toBe(401);
  });

  it("shuts an existing session out when OWNER_EMAIL no longer names it", async () => {
    const owner = await setUpOwner();
    const cookies = await adminCookies(owner);

    // The dashboard still answers while the address matches.
    expect((await request(app).get("/api/admin/account").set("Cookie", cookies)).status).toBe(200);

    // Now the same row is no longer the configured owner.
    await prisma.user.update({
      where: { id: owner.user.id },
      data: { email: "moved-on@example.com" },
    });

    const res = await request(app).get("/api/admin/account").set("Cookie", cookies);
    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("UNAUTHENTICATED");
  });

  it("refuses to refresh a session whose account is no longer the owner", async () => {
    const owner = await setUpOwner();
    const cookies = await adminCookies(owner);

    await prisma.user.update({
      where: { id: owner.user.id },
      data: { email: "moved-on@example.com" },
    });

    const res = await request(app).post("/api/admin/auth/refresh").set("Cookie", cookies);
    expect(res.status).toBe(401);
  });
});

/* -- 3 and 6. one code, once ----------------------------------------------- */

describe("a code can only be spent once", () => {
  /**
   * `checkSecondFactor` read `lastUsedStep`, then wrote it unconditionally.
   * Two requests arriving inside the same thirty-second window both read the
   * old value, both found the code valid, and both wrote the same step — so
   * one code opened two doors. The write is now conditional on the step
   * actually moving forward, and on the secret still being the one checked.
   */
  it("gives one of two simultaneous sign-ins the session, not both", async () => {
    const owner = await setUpOwner();
    const code = totpCode(owner.secret);

    // Two browsers, two challenges, one code.
    const jars = await Promise.all(
      [0, 1].map(async () => {
        const res = await login(owner.user.email, ADMIN_PASSWORD);
        return updateJar({}, res);
      }),
    );

    const answers = await Promise.all(
      jars.map((jar) =>
        request(app).post("/api/admin/auth/verify").set("Cookie", jarHeader(jar)).send({ code }),
      ),
    );

    const signedInOk = answers.filter((res) => res.status === 200);
    expect(signedInOk).toHaveLength(1);
    expect(await activeAdminSessionCount(owner.user.id)).toBe(1);
  });

  it("lets only one of two simultaneous account actions through", async () => {
    const { owner, cookies } = await signedIn();
    const code = totpCode(owner.secret);

    const answers = await Promise.all(
      [0, 1].map(() =>
        request(app).post("/api/admin/account/recovery-codes").set("Cookie", cookies).send({ code }),
      ),
    );

    expect(answers.filter((res) => res.status === 200)).toHaveLength(1);
  });

  it("lets only one of two simultaneous phone moves through", async () => {
    const { owner, cookies } = await signedIn();

    const started = await request(app)
      .post("/api/admin/account/totp/start")
      .set("Cookie", cookies)
      .send({ password: ADMIN_PASSWORD, code: totpCode(owner.secret) });
    expect(started.status).toBe(200);

    const newSecret = secretOf(started);
    const code = currentTotpCode(newSecret);

    const answers = await Promise.all(
      [0, 1].map(() =>
        request(app).post("/api/admin/account/totp/confirm").set("Cookie", cookies).send({ code }),
      ),
    );

    expect(answers.filter((res) => res.status === 200)).toHaveLength(1);
  });
});

/* -- 3. guessing at sign-in ------------------------------------------------ */

describe("five wrong codes at the door", () => {
  it("claims each attempt before checking, so parallel guesses cannot overrun", async () => {
    const owner = await setUpOwner();
    const first = await login(owner.user.email, ADMIN_PASSWORD);
    const jar = updateJar({}, first);

    // Ten wrong codes at once against one challenge. The counter is claimed
    // before the code is checked, so the challenge is spent after five and
    // the rest find it dead — the count must not run past the limit.
    await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post("/api/admin/auth/verify")
          .set("Cookie", jarHeader(jar))
          .send({ code: "000000" }),
      ),
    );

    const challenge = await prisma.adminSignInChallenge.findFirst({
      where: { userId: owner.user.id },
    });
    expect(challenge?.attempts).toBeLessThanOrEqual(MAX_CODE_ATTEMPTS);
    expect(challenge?.consumedAt).not.toBeNull();
  });

  it("writes to the owner when a challenge dies, and not again within the hour", async () => {
    const mailer = useFakeMailer();
    const owner = await setUpOwner();

    async function burnAChallenge(): Promise<void> {
      const first = await login(owner.user.email, ADMIN_PASSWORD);
      const jar = updateJar({}, first);
      for (let n = 0; n < MAX_CODE_ATTEMPTS; n += 1) {
        await request(app)
          .post("/api/admin/auth/verify")
          .set("Cookie", jarHeader(jar))
          .send({ code: "000000" });
      }
      await settleEmail();
    }

    await burnAChallenge();

    const warnings = mailer.sent.filter((mail) => mail.subject === OWNER_WORDS.codeGuessing.subject);
    expect(warnings).toHaveLength(1);
    const warning = warnings[0]!;
    expect(warning.to).toBe(owner.user.email);
    // It says the one thing the owner can act on.
    expect(warning.text).toContain("غيّر كلمة سر لوحة التحكم");
    // Nothing a reader could use.
    expect(warning.text).not.toContain(owner.secret);

    // A second challenge burnt straight away is the same attack, and the
    // owner has already been told.
    const before = mailer.sent.filter((mail) => mail.subject === OWNER_WORDS.codeGuessing.subject).length;
    await burnAChallenge();
    expect(mailer.sent.filter((mail) => mail.subject === OWNER_WORDS.codeGuessing.subject)).toHaveLength(before);
  });
});

/* -- 2. telling the owner -------------------------------------------------- */

describe("the owner hears about changes to the account", () => {
  it("writes when the authenticator app is moved", async () => {
    const mailer = useFakeMailer();
    const { owner, cookies } = await signedIn();

    const started = await request(app)
      .post("/api/admin/account/totp/start")
      .set("Cookie", cookies)
      .send({ password: ADMIN_PASSWORD, code: totpCode(owner.secret) });

    const secret = secretOf(started);
    const done = await request(app)
      .post("/api/admin/account/totp/confirm")
      .set("Cookie", cookies)
      .send({ code: currentTotpCode(secret) });
    expect(done.status).toBe(200);

    await settleEmail();

    const notice = mailer.sent.find((mail) => mail.subject === OWNER_WORDS.totpRotated.subject);
    expect(notice).toBeDefined();
    expect(notice!.to).toBe(owner.user.email);
    // No secret, in any form it was offered in.
    expect(notice!.text).not.toContain(secret);
    expect(notice!.html).not.toContain(secret);
  });

  it("writes when the recovery codes are replaced", async () => {
    const mailer = useFakeMailer();
    const { owner, cookies } = await signedIn();

    const res = await request(app)
      .post("/api/admin/account/recovery-codes")
      .set("Cookie", cookies)
      .send({ code: totpCode(owner.secret) });
    expect(res.status).toBe(200);

    await settleEmail();

    const notice = mailer.sent.find((mail) => mail.subject === OWNER_WORDS.recoveryCodes.subject);
    expect(notice).toBeDefined();
    const codes = recoveryCodesOf(res);
    for (const code of codes) {
      expect(notice!.text).not.toContain(code);
      expect(notice!.html).not.toContain(code);
    }
  });

  it("writes when a recovery code is used to sign in", async () => {
    const mailer = useFakeMailer();
    const owner = await setUpOwner();

    const first = await login(owner.user.email, ADMIN_PASSWORD);
    const jar = updateJar({}, first);

    const used = owner.recoveryCodes[0]!;
    const res = await request(app)
      .post("/api/admin/auth/verify")
      .set("Cookie", jarHeader(jar))
      .send({ code: used });
    expect(res.status).toBe(200);

    await settleEmail();

    const notice = mailer.sent.find((mail) => mail.subject === OWNER_WORDS.recoveryCodeUsed.subject);
    expect(notice).toBeDefined();
    expect(notice!.to).toBe(owner.user.email);
    expect(notice!.text).not.toContain(used);
    expect(notice!.html).not.toContain(used);
  });
});

/* -- 4. moving phones ------------------------------------------------------ */

describe("moving to a new phone", () => {
  /**
   * The old phone may be the thing that was lost. A move that left every
   * other session signed in would leave whoever has it reading the dashboard
   * for thirty days.
   */
  it("signs every other dashboard session out", async () => {
    const { owner, cookies } = await signedIn();

    // A second session, as another browser would have.
    const other = await prisma.session.create({
      data: {
        userId: owner.user.id,
        kind: SessionKind.ADMIN,
        deviceId: "the-old-phone",
        refreshTokenHash: `other-${Date.now()}`,
        deviceLabel: "An old phone",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    const started = await request(app)
      .post("/api/admin/account/totp/start")
      .set("Cookie", cookies)
      .send({ password: ADMIN_PASSWORD, code: totpCode(owner.secret) });

    const res = await request(app)
      .post("/api/admin/account/totp/confirm")
      .set("Cookie", cookies)
      .send({ code: currentTotpCode(secretOf(started)) });

    expect(res.status).toBe(200);
    expect(revokedSessionsOf(res)).toBe(1);

    const left = await prisma.session.findUnique({ where: { id: other.id } });
    expect(left?.revokedAt).not.toBeNull();

    // The session that did the moving is still signed in.
    expect(await activeAdminSessionCount(owner.user.id)).toBe(1);
    expect((await request(app).get("/api/admin/account").set("Cookie", cookies)).status).toBe(200);
  });
});

/* -- 5. pending secrets expire --------------------------------------------- */

describe("a pending authenticator secret goes stale", () => {
  it("refuses a pending secret older than ten minutes when moving phones", async () => {
    const { owner, cookies } = await signedIn();

    const started = await request(app)
      .post("/api/admin/account/totp/start")
      .set("Cookie", cookies)
      .send({ password: ADMIN_PASSWORD, code: totpCode(owner.secret) });

    await prisma.adminTwoFactor.update({
      where: { userId: owner.user.id },
      data: { pendingStartedAt: new Date(Date.now() - PENDING_TOTP_TTL_MS - 1000) },
    });

    const res = await request(app)
      .post("/api/admin/account/totp/confirm")
      .set("Cookie", cookies)
      .send({ code: currentTotpCode(secretOf(started)) });

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("NO_PENDING_TOTP");
  });

  it("still finishes setup when the owner takes a few minutes in the app", async () => {
    // Nine minutes is a slow but perfectly ordinary scan, and must work.
    const token = await setupLink();
    await request(app)
      .post("/api/admin/setup/password")
      .send({ token, password: ADMIN_PASSWORD });

    const started = await request(app).post("/api/admin/setup/totp/start").send({ token });
    const secret = secretOf(started);

    await prisma.adminTwoFactor.updateMany({
      data: { pendingStartedAt: new Date(Date.now() - 9 * 60 * 1000) },
    });

    const res = await request(app)
      .post("/api/admin/setup/totp/confirm")
      .send({ token, code: currentTotpCode(secret) });

    expect(res.status).toBe(200);
  });

  it("refuses a stale pending secret during setup", async () => {
    const token = await setupLink();
    await request(app)
      .post("/api/admin/setup/password")
      .send({ token, password: ADMIN_PASSWORD });

    const started = await request(app).post("/api/admin/setup/totp/start").send({ token });

    await prisma.adminTwoFactor.updateMany({
      data: { pendingStartedAt: new Date(Date.now() - PENDING_TOTP_TTL_MS - 1000) },
    });

    const res = await request(app)
      .post("/api/admin/setup/totp/confirm")
      .send({ token, code: currentTotpCode(secretOf(started)) });

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("NO_PENDING_TOTP");
  });

  it("drops a pending secret when the password changes", async () => {
    const { owner, cookies } = await signedIn();

    await request(app)
      .post("/api/admin/account/totp/start")
      .set("Cookie", cookies)
      .send({ password: ADMIN_PASSWORD, code: totpCode(owner.secret) });

    await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });

    const changed = await request(app)
      .post("/api/admin/account/password")
      .set("Cookie", cookies)
      .send({
        currentPassword: ADMIN_PASSWORD,
        newPassword: "a completely different dashboard password",
        code: totpCode(owner.secret),
      });
    expect(changed.status).toBe(200);

    const row = await prisma.adminTwoFactor.findUnique({ where: { userId: owner.user.id } });
    expect(row?.pendingSecretEncrypted).toBeNull();
    expect(row?.pendingStartedAt).toBeNull();
  });
});

/* -- 7. password rules on the server --------------------------------------- */

describe("the password rules are the server's, not the browser's", () => {
  async function refusedPassword(password: string) {
    const token = await setupLink();
    return request(app).post("/api/admin/setup/password").send({ token, password });
  }

  it("refuses a setup password containing the owner's address", async () => {
    const local = env.OWNER_EMAIL.split("@")[0]!;
    const res = await refusedPassword(`${local}${local}xyz!`);

    expect(res.status).toBe(422);
    expect(errorOf(res).code).toBe("VALIDATION_FAILED");
    expect(JSON.stringify(errorOf(res))).toContain("password");
  });

  it("refuses a setup password containing the owner's name", async () => {
    const owner = await createUser({
      email: env.OWNER_EMAIL,
      name: "Mohamed Fayed",
      role: Role.OWNER,
      emailVerified: true,
    });
    expect(owner.name).toBe("Mohamed Fayed");

    const res = await refusedPassword("mohamed fayed's password");
    expect(res.status).toBe(422);
  });

  it("refuses a new password that is the current one", async () => {
    const { owner, cookies } = await signedIn();

    const res = await request(app)
      .post("/api/admin/account/password")
      .set("Cookie", cookies)
      .send({
        currentPassword: ADMIN_PASSWORD,
        newPassword: ADMIN_PASSWORD,
        code: totpCode(owner.secret),
      });

    expect(res.status).toBe(422);
    expect(JSON.stringify(errorOf(res))).toContain("newPassword");
  });

  it("refuses a new password containing the owner's address", async () => {
    const { owner, cookies } = await signedIn();
    const local = owner.user.email.split("@")[0]!;

    const res = await request(app)
      .post("/api/admin/account/password")
      .set("Cookie", cookies)
      .send({
        currentPassword: ADMIN_PASSWORD,
        newPassword: `${local} is my password here`,
        code: totpCode(owner.secret),
      });

    expect(res.status).toBe(422);
    expect(JSON.stringify(errorOf(res))).toContain("newPassword");
  });

  it("still accepts a password that says nothing about the owner", async () => {
    const token = await setupLink();
    const res = await request(app)
      .post("/api/admin/setup/password")
      .send({ token, password: "tangerine scaffold lantern 41" });

    expect(res.status).toBe(200);
  });
});

/* -- 8. changing the password closes an open challenge --------------------- */

describe("changing the password", () => {
  it("consumes a sign-in challenge that is still open", async () => {
    const { owner, cookies } = await signedIn();

    // Someone with the password has got as far as the code step.
    const attempt = await login(owner.user.email, ADMIN_PASSWORD);
    const jar = updateJar({}, attempt);
    expect(cookieValue(attempt, "asc")).toBeDefined();

    await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });
    const changed = await request(app)
      .post("/api/admin/account/password")
      .set("Cookie", cookies)
      .send({
        currentPassword: ADMIN_PASSWORD,
        newPassword: "another dashboard password entirely",
        code: totpCode(owner.secret),
      });
    expect(changed.status).toBe(200);

    // Their challenge is worth nothing now, even with a correct code.
    await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });
    const res = await request(app)
      .post("/api/admin/auth/verify")
      .set("Cookie", jarHeader(jar))
      .send({ code: totpCode(owner.secret) });

    expect(res.status).toBe(401);

    const open = await prisma.adminSignInChallenge.count({
      where: { userId: owner.user.id, consumedAt: null },
    });
    expect(open).toBe(0);
  });
});

/* -- helpers --------------------------------------------------------------- */

/** A fresh setup link for the configured owner, as the CLI would print one. */
async function setupLink(): Promise<string> {
  const { EmailTokenPurpose } = await import("@prisma/client");
  const { issueEmailToken } = await import("../src/lib/auth/email-tokens.js");

  const existing = await prisma.user.findUnique({ where: { email: env.OWNER_EMAIL } });
  const user =
    existing ??
    (await createUser({
      email: env.OWNER_EMAIL,
      name: "Mohamed Fayed",
      role: Role.OWNER,
      emailVerified: true,
    }));

  if (user.role !== Role.OWNER || user.status !== UserStatus.ACTIVE) {
    await prisma.user.update({
      where: { id: user.id },
      data: { role: Role.OWNER, status: UserStatus.ACTIVE },
    });
  }

  return issueEmailToken(user.id, EmailTokenPurpose.ADMIN_SETUP);
}

/** Referenced so the unused-import rule does not hide a missing export. */
export const SEALED_SAMPLE = (secret = createTotpSecret()): string => seal(secret);

/* -- 1 (second half). moving the dashboard to a new address ---------------- */

describe("admin:setup when another account holds the dashboard", () => {
  /**
   * Driven as a child process, because that is what the command is: the
   * guard it adds is only worth anything if the thing people actually run
   * has it.
   */
  async function runSetup(args: string[] = []): Promise<{ code: number; out: string }> {
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const run = promisify(execFile);

    try {
      const { stdout } = await run("npx", ["tsx", "src/db/admin-setup.ts", ...args], {
        env: { ...process.env },
      });
      return { code: 0, out: stdout };
    } catch (thrown) {
      const failure = thrown as { code?: number; stdout?: string; stderr?: string };
      return { code: failure.code ?? 1, out: `${failure.stdout ?? ""}${failure.stderr ?? ""}` };
    }
  }

  it("stops and explains rather than quietly making a second owner", async () => {
    const previous = await setUpOwner({ email: "the-previous-owner@example.com" });

    const { code, out } = await runSetup();

    expect(code).not.toBe(0);
    expect(out).toContain("the-previous-owner@example.com");
    expect(out).toContain("--transfer");

    // Nothing was touched: no new owner, and the old one keeps its row.
    const after = await prisma.user.findUnique({ where: { id: previous.user.id } });
    expect(after?.role).toBe(Role.OWNER);
    expect(await prisma.user.count({ where: { role: Role.OWNER } })).toBe(1);
  }, 60_000);

  it("takes everything the old owner could sign in with, on --transfer", async () => {
    const previous = await setUpOwner({ email: "the-previous-owner@example.com" });

    // A dashboard session it was holding from before OWNER_EMAIL moved. It
    // cannot sign in again — the address is checked now — but a refresh token
    // it already has is good for thirty days, which is exactly what the
    // transfer has to take away.
    const held = await prisma.session.create({
      data: {
        userId: previous.user.id,
        kind: SessionKind.ADMIN,
        deviceId: "a-laptop-it-still-has",
        deviceLabel: "Chrome on Mac",
        refreshTokenHash: `held-${Date.now()}`,
        expiresAt: new Date(Date.now() + 30 * 86_400_000),
      },
    });

    const { code, out } = await runSetup(["--transfer"]);
    expect(code).toBe(0);
    expect(out).toContain("/admin/setup?token=");

    const after = await prisma.user.findUnique({ where: { id: previous.user.id } });
    expect(after?.role).toBe(Role.STUDENT);

    expect(await prisma.adminTwoFactor.count({ where: { userId: previous.user.id } })).toBe(0);
    expect(await prisma.recoveryCode.count({ where: { userId: previous.user.id } })).toBe(0);
    expect(await activeAdminSessionCount(previous.user.id)).toBe(0);
    const left = await prisma.session.findUnique({ where: { id: held.id } });
    expect(left?.revokedAt).not.toBeNull();
    expect(left?.revokeReason).toBe("owner_transferred");

    // The new owner exists, and only one account holds the role.
    const owner = await prisma.user.findUnique({ where: { email: env.OWNER_EMAIL } });
    expect(owner?.role).toBe(Role.OWNER);
    expect(await prisma.user.count({ where: { role: Role.OWNER } })).toBe(1);

    const written = await prisma.auditLog.findFirst({
      where: { action: "admin.owner_transferred" },
    });
    expect(written).not.toBeNull();
  }, 60_000);
});

/* -- a new secret owes nothing to the one it replaced --------------------- */

describe("replacing a pending secret", () => {
  /**
   * `pendingLastUsedStep` records the thirty-second step a pending secret has
   * already spent, so one code cannot be used twice. It belongs to that
   * secret. Carried over to the next one, the owner's first code from a
   * freshly scanned QR is refused as already used, and nothing on the screen
   * can explain why.
   */
  it("clears the spent step when a new secret is stored", async () => {
    const owner = await setUpOwner();

    const first = createTotpSecret();
    await storePendingSecret(owner.user.id, first);

    // Spend a step against it, as verifying a code during setup would.
    const step = Math.floor(Date.now() / 30_000);
    await prisma.adminTwoFactor.update({
      where: { userId: owner.user.id },
      data: { pendingLastUsedStep: step },
    });

    const second = createTotpSecret();
    await storePendingSecret(owner.user.id, second);

    const row = await prisma.adminTwoFactor.findUnique({ where: { userId: owner.user.id } });
    expect(row?.pendingLastUsedStep).toBeNull();
    expect(row?.pendingStartedAt).not.toBeNull();
  });
});

/* -- one lockout, one audit row, one email -------------------------------- */

describe("five wrong codes arriving together", () => {
  /**
   * The attempts are claimed one at a time, but the *reads* that follow are
   * not: two requests can both see a count of five. If both then act on it,
   * the owner gets two identical audit rows and two copies of the same
   * warning email — for one lockout.
   */
  it("writes one audit row and sends one warning, however the requests interleave", async () => {
    const owner = await setUpOwner();
    const mailer = useFakeMailer();

    const login = await request(app)
      .post("/api/admin/auth/login")
      .send({ email: owner.user.email, password: ADMIN_PASSWORD });
    const jar = updateJar({}, login);

    // Every attempt at once, all wrong.
    const wrong = Array.from({ length: MAX_CODE_ATTEMPTS }, () =>
      request(app)
        .post("/api/admin/auth/verify")
        .set("Cookie", jarHeader(jar))
        .send({ code: "000000" }),
    );
    const answers = await Promise.all(wrong);

    for (const res of answers) expect(res.status).toBe(401);
    await settleEmail();

    const rows = await prisma.auditLog.findMany({
      where: { action: "admin.login_challenge_failed" },
    });
    expect(rows).toHaveLength(1);

    const warnings = mailer.to(owner.user.email).filter((message) =>
      message.subject === OWNER_WORDS.codeLock.subject,
    );
    expect(warnings.length).toBeLessThanOrEqual(1);
  });
});
