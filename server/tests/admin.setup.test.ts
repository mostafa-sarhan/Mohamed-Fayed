import { execFileSync } from "node:child_process";
import { EmailTokenPurpose } from "@prisma/client";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { hashEmailToken, issueEmailToken } from "../src/lib/auth/email-tokens.js";
import { verifyPassword } from "../src/lib/auth/password.js";
import { hashRecoveryCode } from "../src/lib/auth/recovery-codes.js";
import { open } from "../src/lib/secret-box.js";
import { currentTotpCode } from "../src/lib/auth/totp.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  ADMIN_PASSWORD,
  activeAdminSessionCount,
  createOwner,
  createUser,
  errorOf,
  liveTokenCount,
  resetDatabase,
  setUpOwner,
} from "./setup/helpers.js";

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

/** A setup link for a freshly made owner, as the CLI would print one. */
async function startSetup(): Promise<{ token: string; userId: string }> {
  const user = await createOwner({ password: null });
  return { token: await issueEmailToken(user.id, EmailTokenPurpose.ADMIN_SETUP), userId: user.id };
}

function check(token: string) {
  return request(app).post("/api/admin/setup/check").send({ token });
}

function setPassword(token: string, password: string) {
  return request(app).post("/api/admin/setup/password").send({ token, password });
}

function startTotp(token: string) {
  return request(app).post("/api/admin/setup/totp/start").send({ token });
}

function confirmTotp(token: string, code: string) {
  return request(app).post("/api/admin/setup/totp/confirm").send({ token, code });
}

/** The whole flow, ending signed up but not signed in. */
async function completeSetup(token: string) {
  await setPassword(token, ADMIN_PASSWORD);
  const started = await startTotp(token);
  const secret = (started.body as { secret: string }).secret;
  const confirmed = await confirmTotp(token, currentTotpCode(secret));
  return { secret, confirmed };
}

describe("the setup link", () => {
  it("names the account it belongs to", async () => {
    const { token } = await startSetup();

    const res = await check(token);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, email: env.OWNER_EMAIL, passwordSet: false });
  });

  it("refuses a forged token", async () => {
    await startSetup();

    const res = await check("not-a-real-token");

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("TOKEN_INVALID");
  });

  it("refuses an expired token", async () => {
    const { token } = await startSetup();
    await prisma.emailToken.update({
      where: { tokenHash: hashEmailToken(token) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const res = await check(token);

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("TOKEN_INVALID");
  });

  it("refuses a token meant for something else", async () => {
    const user = await createOwner({ password: null });
    const token = await issueEmailToken(user.id, EmailTokenPurpose.VERIFY_EMAIL);

    const res = await check(token);

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("TOKEN_INVALID");
  });

  it("dies when a newer one is issued", async () => {
    const { token: first, userId } = await startSetup();
    const second = await issueEmailToken(userId, EmailTokenPurpose.ADMIN_SETUP);

    expect((await check(first)).status).toBe(400);
    expect((await check(second)).status).toBe(200);
    expect(await liveTokenCount(userId, EmailTokenPurpose.ADMIN_SETUP)).toBe(1);
  });

  it("survives every step until the last one", async () => {
    const { token } = await startSetup();

    expect((await setPassword(token, ADMIN_PASSWORD)).status).toBe(200);
    expect((await check(token)).status).toBe(200);
    expect((await startTotp(token)).status).toBe(200);
    // Still alive after three requests, which is the point of not spending it
    // until setup finishes.
    expect((await check(token)).status).toBe(200);
  });

  it("is spent once setup finishes, and cannot be used again", async () => {
    const { token, userId } = await startSetup();

    await completeSetup(token);

    expect((await check(token)).status).toBe(400);
    expect(await liveTokenCount(userId, EmailTokenPurpose.ADMIN_SETUP)).toBe(0);
  });
});

describe("setting the password", () => {
  it("refuses anything under twelve characters, and sets nothing", async () => {
    const { token, userId } = await startSetup();

    const res = await setPassword(token, "shortish-11");

    expect(res.status).toBe(422);
    expect(errorOf(res).issues?.[0]?.path).toBe("password");
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.passwordHash).toBeNull();
  });

  it("refuses anything over 128 characters", async () => {
    const { token } = await startSetup();

    const res = await setPassword(token, "a".repeat(129));

    expect(res.status).toBe(422);
  });

  it("stores an argon2id hash, never the password", async () => {
    const { token, userId } = await startSetup();

    expect((await setPassword(token, ADMIN_PASSWORD)).status).toBe(200);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user.passwordHash).not.toContain(ADMIN_PASSWORD);
    expect(await verifyPassword(user.passwordHash ?? "", ADMIN_PASSWORD)).toBe(true);
    expect(user.passwordChangedAt).toBeInstanceOf(Date);
  });

  it("is reported by check, so a reopened page knows where it is", async () => {
    const { token } = await startSetup();
    await setPassword(token, ADMIN_PASSWORD);

    const res = await check(token);

    expect(res.body).toMatchObject({ passwordSet: true });
  });
});

describe("enrolling the authenticator app", () => {
  it("refuses before a password is set", async () => {
    const { token } = await startSetup();

    const res = await startTotp(token);

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("PASSWORD_REQUIRED");
  });

  it("returns a QR code, a URI and the key to type by hand", async () => {
    const { token } = await startSetup();
    await setPassword(token, ADMIN_PASSWORD);

    const res = await startTotp(token);

    expect(res.status).toBe(200);
    const body = res.body as { otpauthUrl: string; qrDataUrl: string; secret: string };
    expect(body.otpauthUrl).toContain("otpauth://totp/Mohamed%20Fayed:");
    expect(body.otpauthUrl).toContain(encodeURIComponent(env.OWNER_EMAIL));
    expect(body.otpauthUrl).toContain(`secret=${body.secret}`);
    expect(body.qrDataUrl.startsWith("data:image/png;base64,")).toBe(true);
    expect(body.qrDataUrl.length).toBeGreaterThan(500);
  });

  it("keeps the new secret pending, and encrypted", async () => {
    const { token, userId } = await startSetup();
    await setPassword(token, ADMIN_PASSWORD);

    const started = await startTotp(token);
    const { secret } = started.body as { secret: string };

    const row = await prisma.adminTwoFactor.findUniqueOrThrow({ where: { userId } });
    // Nothing can be signed in with a secret the app has not proved it has.
    expect(row.secretEncrypted).toBeNull();
    expect(row.enabledAt).toBeNull();
    // The ciphertext is not the secret, and does not contain it.
    expect(row.pendingSecretEncrypted).not.toBe(secret);
    expect(row.pendingSecretEncrypted).not.toContain(secret);
    expect(open(row.pendingSecretEncrypted ?? "")).toBe(secret);
  });

  it("replaces the pending secret when asked again", async () => {
    const { token, userId } = await startSetup();
    await setPassword(token, ADMIN_PASSWORD);

    const first = (await startTotp(token)).body as { secret: string };
    const second = (await startTotp(token)).body as { secret: string };

    expect(second.secret).not.toBe(first.secret);
    const row = await prisma.adminTwoFactor.findUniqueOrThrow({ where: { userId } });
    expect(open(row.pendingSecretEncrypted ?? "")).toBe(second.secret);

    // And the one that was scanned by mistake is now worthless.
    const res = await confirmTotp(token, currentTotpCode(first.secret));
    expect(res.status).toBe(401);
  });

  it("refuses a wrong code without spending the link", async () => {
    const { token } = await startSetup();
    await setPassword(token, ADMIN_PASSWORD);
    await startTotp(token);

    const res = await confirmTotp(token, "000000");

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("INVALID_CODE");
    // Mistyping a code must not send anyone back to the command line.
    expect((await check(token)).status).toBe(200);
  });

  it("refuses confirming before anything was started", async () => {
    const { token } = await startSetup();
    await setPassword(token, ADMIN_PASSWORD);

    const res = await confirmTotp(token, "000000");

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("NO_PENDING_TOTP");
  });

  it("makes the secret live and hands over ten recovery codes", async () => {
    const { token, userId } = await startSetup();

    const { secret, confirmed } = await completeSetup(token);

    expect(confirmed.status).toBe(200);
    const { recoveryCodes } = confirmed.body as { recoveryCodes: string[] };
    expect(recoveryCodes).toHaveLength(10);
    for (const code of recoveryCodes) expect(code).toMatch(/^[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}$/);
    expect(new Set(recoveryCodes).size).toBe(10);

    const row = await prisma.adminTwoFactor.findUniqueOrThrow({ where: { userId } });
    expect(open(row.secretEncrypted ?? "")).toBe(secret);
    expect(row.pendingSecretEncrypted).toBeNull();
    expect(row.enabledAt).toBeInstanceOf(Date);
    // The confirming code is spent, so it cannot be replayed.
    expect(row.lastUsedStep).toBeGreaterThan(0);
  });

  it("stores the recovery codes only as hashes", async () => {
    const { token, userId } = await startSetup();

    const { confirmed } = await completeSetup(token);
    const { recoveryCodes } = confirmed.body as { recoveryCodes: string[] };

    const rows = await prisma.recoveryCode.findMany({ where: { userId } });
    expect(rows).toHaveLength(10);
    for (const row of rows) {
      expect(recoveryCodes).not.toContain(row.codeHash);
      expect(row.usedAt).toBeNull();
    }
    // The hash of a real code is in there; the code itself is not.
    expect(rows.map((row) => row.codeHash)).toContain(hashRecoveryCode(recoveryCodes[0] ?? ""));
  });

  it("does not sign anyone in", async () => {
    const { token } = await startSetup();

    const { confirmed } = await completeSetup(token);

    expect(confirmed.headers["set-cookie"]).toBeUndefined();
    expect(confirmed.body).not.toHaveProperty("accessToken");
  });
});

describe("the admin:setup command", () => {
  /** Runs the real command against the test database. */
  function run(args: string[] = []): string {
    return execFileSync("npx", ["tsx", "src/db/admin-setup.ts", ...args], {
      env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL_TEST ?? "" },
      encoding: "utf8",
      stdio: "pipe",
    });
  }

  it("creates the owner and prints a link that works", async () => {
    const output = run();

    expect(output).toContain(`${env.CLIENT_ORIGIN}/admin/setup?token=`);
    const token = /token=([A-Za-z0-9_-]+)/.exec(output)?.[1] ?? "";

    const res = await check(token);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: env.OWNER_EMAIL });

    const user = await prisma.user.findUniqueOrThrow({ where: { email: env.OWNER_EMAIL } });
    expect(user.role).toBe("OWNER");
  });

  it("refuses to start again when the owner is already set up", async () => {
    await setUpOwner();

    const output = run();

    expect(output).toContain("already set up");
    expect(output).toContain("--reset");
    expect(output).not.toContain("/admin/setup?token=");
  });

  it("clears everything and prints a new link with --reset", async () => {
    const owner = await setUpOwner();
    await prisma.session.create({
      data: {
        userId: owner.user.id,
        kind: "ADMIN",
        deviceId: "device-1",
        deviceLabel: "Chrome on macOS",
        refreshTokenHash: `hash-${Math.random()}`,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });

    const output = run(["--reset"]);

    expect(output).toContain("/admin/setup?token=");
    const user = await prisma.user.findUniqueOrThrow({ where: { id: owner.user.id } });
    expect(user.passwordHash).toBeNull();
    expect(await prisma.adminTwoFactor.count({ where: { userId: owner.user.id } })).toBe(0);
    expect(await prisma.recoveryCode.count({ where: { userId: owner.user.id } })).toBe(0);
    expect(await activeAdminSessionCount(owner.user.id)).toBe(0);
  });

  it("sets up again straight away after --reset", async () => {
    const owner = await setUpOwner();

    // The old app's last code, as if it had just been used. Nothing about it
    // may follow the account into the new enrolment: the first code the new
    // app shows will very often be in this same window, and refusing it
    // sends someone back round the setup flow for no reason.
    const step = Math.floor(Date.now() / 30_000);
    await prisma.adminTwoFactor.updateMany({
      where: { userId: owner.user.id },
      data: { lastUsedStep: step },
    });

    const token = /token=([A-Za-z0-9_-]+)/.exec(run(["--reset"]))?.[1] ?? "";

    await setPassword(token, ADMIN_PASSWORD);
    const started = await startTotp(token);
    const secret = (started.body as { secret: string }).secret;

    const confirmed = await confirmTotp(token, currentTotpCode(secret, step * 30 + 15));
    expect(confirmed.status).toBe(200);
  });

  it("promotes an account that exists but is not the owner", async () => {
    await createUser({ email: env.OWNER_EMAIL, password: null });

    const output = run();

    expect(output).toContain("/admin/setup?token=");
    const user = await prisma.user.findUniqueOrThrow({ where: { email: env.OWNER_EMAIL } });
    expect(user.role).toBe("OWNER");
  });
});
