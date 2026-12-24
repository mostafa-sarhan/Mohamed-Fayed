import { Role, UserStatus } from "@prisma/client";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { setGoogleVerifier } from "../src/lib/auth/google.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { hashOpaqueToken } from "../src/lib/auth/tokens.js";
import { MAX_CODE_ATTEMPTS } from "../src/modules/admin/services/auth.service.js";
import { RATE_LIMITS, resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  ADMIN_PASSWORD,
  activeAdminSessionCount,
  activeSessionCount,
  adminCookies,
  clearFakeMailer,
  cookieAttributes,
  cookieValue,
  createUser,
  errorOf,
  fakeGoogleVerifier,
  jarHeader,
  type Jar,
  resetDatabase,
  setUpOwner,
  settleEmail,
  signInAdmin,
  totpCode,
  updateJar,
  useFakeMailer,
  VALID_PASSWORD,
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

function login(email: string, password: string) {
  return request(app).post("/api/admin/auth/login").send({ email, password });
}

function verify(jar: Jar, code: string) {
  return request(app)
    .post("/api/admin/auth/verify")
    .set("Cookie", jarHeader(jar))
    .send({ code });
}

/** The one answer every sign-in failure gives. */
function expectRefused(res: { status: number; body: unknown }): void {
  expect(res.status).toBe(401);
  expect((res.body as { error: { code: string } }).error.code).toBe("INVALID_CREDENTIALS");
}

describe("the password step", () => {
  it("asks for a code without creating a session", async () => {
    const owner = await setUpOwner();

    const res = await login(owner.user.email, ADMIN_PASSWORD);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ step: "code" });
    expect(cookieValue(res, "asc")).toBeDefined();
    // Nothing that can read anything.
    expect(cookieValue(res, "aat")).toBeUndefined();
    expect(cookieValue(res, "art")).toBeUndefined();
    expect(await activeAdminSessionCount(owner.user.id)).toBe(0);
  });

  it("scopes the challenge cookie to the sign-in routes and nothing else", async () => {
    const owner = await setUpOwner();

    const res = await login(owner.user.email, ADMIN_PASSWORD);

    const attributes = cookieAttributes(res, "asc");
    expect(attributes).toContain("httponly");
    expect(attributes).toContain("samesite=strict");
    expect(attributes).toContain("path=/api/admin/auth");
  });

  it("gives one answer to a wrong password, an unknown address and a student", async () => {
    const owner = await setUpOwner();
    await createUser({ email: "student@example.com" });

    const answers = [
      await login(owner.user.email, "the wrong password entirely"),
      await login("nobody-at-all@example.com", ADMIN_PASSWORD),
      await login("student@example.com", VALID_PASSWORD),
    ];

    for (const res of answers) expectRefused(res);
    // Byte for byte the same, so nothing can be told apart by reading it.
    expect(new Set(answers.map((res) => JSON.stringify(res.body))).size).toBe(1);
  });

  it("refuses the owner while setup is unfinished", async () => {
    // A password, but no authenticator app: half-finished setup is no sign-in.
    const user = await createUser({
      email: env.OWNER_EMAIL,
      password: ADMIN_PASSWORD,
      role: Role.OWNER,
    });

    const res = await login(user.email, ADMIN_PASSWORD);

    expectRefused(res);
    expect(await prisma.adminSignInChallenge.count()).toBe(0);
  });

  it("refuses a suspended owner", async () => {
    const owner = await setUpOwner();
    await prisma.user.update({
      where: { id: owner.user.id },
      data: { status: UserStatus.SUSPENDED },
    });

    expectRefused(await login(owner.user.email, ADMIN_PASSWORD));
  });

  it("kills the previous challenge when the owner starts again", async () => {
    const owner = await setUpOwner();

    const first = updateJar({}, await login(owner.user.email, ADMIN_PASSWORD));
    await login(owner.user.email, ADMIN_PASSWORD);

    // The abandoned challenge took its five attempts with it.
    expectRefused(await verify(first, totpCode(owner.secret)));
    expect(await prisma.adminSignInChallenge.count({ where: { consumedAt: null } })).toBe(1);
  });

  it("records the attempt without writing the password anywhere", async () => {
    const owner = await setUpOwner();

    await login(owner.user.email, "the wrong password entirely");

    const rows = await prisma.auditLog.findMany();
    expect(rows.map((row) => row.action)).toContain("admin.login_failed");
    expect(JSON.stringify(rows)).not.toContain("the wrong password entirely");
    expect(JSON.stringify(rows)).not.toContain(ADMIN_PASSWORD);
  });

  it("stops after five tries at one account", async () => {
    const owner = await setUpOwner();
    const tries = RATE_LIMITS.adminLoginPerAccount.limit;

    for (let attempt = 0; attempt < tries; attempt += 1) {
      expectRefused(await login(owner.user.email, "wrong password here"));
    }

    // Even the right password, now.
    const res = await login(owner.user.email, ADMIN_PASSWORD);
    expect(res.status).toBe(429);
    expect(errorOf(res).code).toBe("RATE_LIMITED");
  });
});

describe("the code step", () => {
  it("signs the owner in", async () => {
    const owner = await setUpOwner();

    const { verify: res, jar } = await signInAdmin(owner);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(jar.aat).toBeDefined();
    expect(jar.art).toBeDefined();
    // The challenge has done its job and is gone.
    expect(jar.asc).toBeUndefined();
    expect(await activeAdminSessionCount(owner.user.id)).toBe(1);
  });

  it("scopes the admin cookies away from the rest of the site", async () => {
    const owner = await setUpOwner();

    const { verify: res } = await signInAdmin(owner);

    expect(cookieAttributes(res, "aat")).toContain("path=/api/admin");
    expect(cookieAttributes(res, "aat")).toContain("samesite=strict");
    expect(cookieAttributes(res, "aat")).toContain("httponly");
    expect(cookieAttributes(res, "art")).toContain("path=/api/admin/auth");
    expect(cookieAttributes(res, "art")).toContain("httponly");
  });

  it("refuses with no challenge at all", async () => {
    await setUpOwner();

    expectRefused(await verify({}, "000000"));
  });

  it("refuses a code of the wrong length without falling over", async () => {
    const owner = await setUpOwner();
    const jar = updateJar({}, await login(owner.user.email, ADMIN_PASSWORD));

    for (const code of ["12345", "1234567", "not-a-code"]) {
      const res = await verify(jar, code);
      expect(res.status, code).toBe(401);
      expect(errorOf(res).code).toBe("INVALID_CREDENTIALS");
    }
  });

  it("refuses a challenge that has expired", async () => {
    const owner = await setUpOwner();
    const jar = updateJar({}, await login(owner.user.email, ADMIN_PASSWORD));

    await prisma.adminSignInChallenge.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    expectRefused(await verify(jar, totpCode(owner.secret)));
    expect(await activeAdminSessionCount(owner.user.id)).toBe(0);
  });

  it("refuses a challenge presented from another browser", async () => {
    const owner = await setUpOwner();
    const jar = updateJar({}, await login(owner.user.email, ADMIN_PASSWORD));

    // The same challenge cookie, a different device id.
    const stolen = { ...jar, did: "some-other-browser" };

    expectRefused(await verify(stolen, totpCode(owner.secret)));
  });

  it("dies after five wrong codes", async () => {
    const owner = await setUpOwner();
    const jar = updateJar({}, await login(owner.user.email, ADMIN_PASSWORD));

    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
      expectRefused(await verify(jar, "000000"));
    }

    // Right code, dead challenge.
    expectRefused(await verify(jar, totpCode(owner.secret)));
    expect(await activeAdminSessionCount(owner.user.id)).toBe(0);
  });

  it("will not take the same code twice", async () => {
    const owner = await setUpOwner();
    const code = totpCode(owner.secret);

    const first = await signInAdmin(owner, { code });
    expect(first.verify.status).toBe(200);

    const second = await signInAdmin(owner, { code });
    expectRefused(second.verify);
  });

  it("accepts a code from the step before, for a slow phone clock", async () => {
    const owner = await setUpOwner();
    const code = totpCode(owner.secret, Date.now() - 30_000);

    const { verify: res } = await signInAdmin(owner, { code });

    expect(res.status).toBe(200);
  });

  it("refuses a code two steps old", async () => {
    const owner = await setUpOwner();
    const code = totpCode(owner.secret, Date.now() - 90_000);

    const { verify: res } = await signInAdmin(owner, { code });

    expectRefused(res);
  });

  it("takes a recovery code, once, and says how many are left", async () => {
    const owner = await setUpOwner();
    const code = owner.recoveryCodes[0] ?? "";

    const first = await signInAdmin(owner, { code });
    expect(first.verify.status).toBe(200);
    expect(first.verify.body).toEqual({ ok: true, recoveryCodesLeft: 9 });

    const second = await signInAdmin(owner, { code });
    expectRefused(second.verify);
  });

  it("says nothing about recovery codes on an ordinary sign-in", async () => {
    const owner = await setUpOwner();

    const { verify: res } = await signInAdmin(owner);

    expect(res.body).not.toHaveProperty("recoveryCodesLeft");
  });

  it("stores the challenge only as a hash", async () => {
    const owner = await setUpOwner();
    const res = await login(owner.user.email, ADMIN_PASSWORD);
    const token = cookieValue(res, "asc") ?? "";

    const row = await prisma.adminSignInChallenge.findFirstOrThrow();

    expect(row.tokenHash).not.toBe(token);
    expect(row.tokenHash).toBe(hashOpaqueToken(token));
  });

  it("gives the owner an admin session, not a student one", async () => {
    const owner = await setUpOwner();

    await signInAdmin(owner);

    expect(await activeAdminSessionCount(owner.user.id)).toBe(1);
    // Invisible to the device limit, which is about sharing a course.
    expect(await activeSessionCount(owner.user.id)).toBe(0);
  });
});

describe("the new-device email", () => {
  it("writes to the owner the first time a browser signs in", async () => {
    const mail = useFakeMailer();
    const owner = await setUpOwner();

    await signInAdmin(owner);
    await settleEmail();

    expect(mail.sent).toHaveLength(1);
    expect(mail.to(owner.user.email)).toHaveLength(1);
    expect(mail.last()?.subject).toBe(OWNER_WORDS.newDevice.subject);
    // The hour it happened, in the owner's own clock and named as such.
    expect(mail.last()?.text).toContain("بتوقيت القاهرة");
    // What happened, and what to do about it — not a link that dismisses it.
    expect(mail.last()?.text).toContain("غيّر كلمة سر لوحة التحكم");
  });

  it("says nothing the second time that browser signs in", async () => {
    const mail = useFakeMailer();
    const owner = await setUpOwner();

    const first = await signInAdmin(owner);
    await settleEmail();
    mail.sent.length = 0;

    // The same browser: same device cookie. The replay guard remembers the
    // step the first sign-in used, so this stands in for "half a minute
    // later, with the next code" without the test having to wait for one.
    await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });

    const did = first.jar.did ?? "";
    const again = await request(app)
      .post("/api/admin/auth/login")
      .set("Cookie", `did=${did}`)
      .send({ email: owner.user.email, password: ADMIN_PASSWORD });

    const res = await verify(updateJar({ did }, again), totpCode(owner.secret));
    await settleEmail();

    expect(res.status).toBe(200);
    expect(mail.sent).toHaveLength(0);
  });

  it("does not fail the sign-in when the mail server is down", async () => {
    useFakeMailer({ failWith: "550 mailbox unavailable" });
    const owner = await setUpOwner();

    const { verify: res } = await signInAdmin(owner);
    await settleEmail();

    expect(res.status).toBe(200);
    expect(await activeAdminSessionCount(owner.user.id)).toBe(1);
  });

  it("keeps only a hash of the device id", async () => {
    const owner = await setUpOwner();

    const { jar } = await signInAdmin(owner);

    const row = await prisma.adminKnownDevice.findFirstOrThrow();
    expect(row.deviceIdHash).not.toBe(jar.did);
    expect(row.deviceIdHash).toBe(hashOpaqueToken(jar.did ?? ""));
  });
});

describe("the owner at the students' door", () => {
  it("is refused by the student sign-in, exactly as a wrong password is", async () => {
    const owner = await setUpOwner();

    const asOwner = await request(app)
      .post("/api/auth/login")
      .send({ email: owner.user.email, password: ADMIN_PASSWORD });

    const asStranger = await request(app)
      .post("/api/auth/login")
      .send({ email: "nobody-at-all@example.com", password: ADMIN_PASSWORD });

    expect(asOwner.status).toBe(401);
    expect(asOwner.body).toEqual(asStranger.body);
    expect(await activeSessionCount(owner.user.id)).toBe(0);
  });

  it("is refused by Google sign-in, exactly as a bad token is", async () => {
    const owner = await setUpOwner();
    await prisma.user.update({
      where: { id: owner.user.id },
      data: { googleSub: "google-owner" },
    });
    setGoogleVerifier(fakeGoogleVerifier({ sub: "google-owner", email: owner.user.email }));

    const asOwner = await request(app).post("/api/auth/google").send({ credential: "token" });
    const asBadToken = await request(app).post("/api/auth/google").send({ credential: "invalid" });

    expect(asOwner.status).toBe(401);
    expect(asOwner.body).toEqual(asBadToken.body);
    expect(await activeSessionCount(owner.user.id)).toBe(0);
    setGoogleVerifier(null);
  });

  it("cannot use an admin session on the students' side of the site", async () => {
    const owner = await setUpOwner();
    const cookies = await adminCookies(owner);

    // The admin access cookie is scoped to /api/admin, so this is the shape of
    // the attack: take its value and present it as a student access cookie.
    const stolen = /aat=([^;]+)/.exec(cookies)?.[1] ?? "";
    const res = await request(app).get("/api/auth/me").set("Cookie", `at=${stolen}`);

    expect(res.status).toBe(401);
  });
});

/* -- being kept out of your own account ------------------------------------ */

describe("the per-account sign-in limit", () => {
  /**
   * Keyed on the email alone, this limit is a way to lock the owner out.
   * The address is on the website; five wrong passwords every quarter of an
   * hour, from anywhere, and the one person who needs to get in cannot.
   *
   * A device this account has signed in from before gets a bucket of its
   * own. Everyone else keeps sharing the account's, so the limit still bites
   * where the guessing actually happens.
   */
  const KNOWN_DEVICE = "device-the-owner-uses";

  async function remember(userId: string, deviceId: string): Promise<void> {
    await prisma.adminKnownDevice.create({
      data: {
        userId,
        deviceIdHash: hashOpaqueToken(deviceId),
        label: "Chrome on Mac",
      },
    });
  }

  const loginFrom = (email: string, password: string, deviceId?: string) => {
    const call = request(app).post("/api/admin/auth/login");
    if (deviceId !== undefined) call.set("Cookie", `did=${deviceId}`);
    return call.send({ email, password });
  };

  async function useUpTheSharedBucket(email: string): Promise<void> {
    for (let n = 0; n < RATE_LIMITS.adminLoginPerAccount.limit; n += 1) {
      await loginFrom(email, "not the password");
    }
  }

  it("lets a known device in after a stranger has used up the shared bucket", async () => {
    const owner = await setUpOwner();
    await remember(owner.user.id, KNOWN_DEVICE);

    await useUpTheSharedBucket(owner.user.email);

    // The stranger is now locked out, as they should be.
    expect((await loginFrom(owner.user.email, ADMIN_PASSWORD)).status).toBe(429);

    // The owner, at their own desk, is not.
    const res = await loginFrom(owner.user.email, ADMIN_PASSWORD, KNOWN_DEVICE);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ step: "code" });
  });

  it("still holds a known device to five tries", async () => {
    const owner = await setUpOwner();
    await remember(owner.user.id, KNOWN_DEVICE);

    for (let n = 0; n < RATE_LIMITS.adminLoginPerAccount.limit; n += 1) {
      const res = await loginFrom(owner.user.email, "wrong", KNOWN_DEVICE);
      expect(res.status).toBe(401);
    }

    // A stolen laptop is not an unlimited supply of guesses.
    expect((await loginFrom(owner.user.email, ADMIN_PASSWORD, KNOWN_DEVICE)).status).toBe(429);
  });

  it("gives a made-up device cookie no extra tries at all", async () => {
    const owner = await setUpOwner();
    await remember(owner.user.id, KNOWN_DEVICE);

    await useUpTheSharedBucket(owner.user.email);

    // A fresh cookie, and one that is simply invented: both share the
    // account's bucket, which is spent.
    expect((await loginFrom(owner.user.email, ADMIN_PASSWORD, "brand-new-device")).status).toBe(429);
    expect((await loginFrom(owner.user.email, ADMIN_PASSWORD, KNOWN_DEVICE + "x")).status).toBe(429);
  });

  it("gives a device belonging to another account no help either", async () => {
    const owner = await setUpOwner();
    const other = await createUser({ email: "someone-else@example.com" });
    await remember(other.id, KNOWN_DEVICE);

    await useUpTheSharedBucket(owner.user.email);

    expect((await loginFrom(owner.user.email, ADMIN_PASSWORD, KNOWN_DEVICE)).status).toBe(429);
  });

  /** Telling the two apart would turn this into a way to enumerate devices. */
  it("answers a wrong password the same way whichever device asks", async () => {
    const owner = await setUpOwner();
    await remember(owner.user.id, KNOWN_DEVICE);

    const known = await loginFrom(owner.user.email, "wrong", KNOWN_DEVICE);
    const stranger = await loginFrom(owner.user.email, "wrong", "some-other-device");
    const unknownAccount = await loginFrom("nobody@example.com", "wrong", KNOWN_DEVICE);

    expect(known.status).toBe(401);
    expect(stranger.status).toBe(401);
    expect(unknownAccount.status).toBe(401);
    expect(new Set([known, stranger, unknownAccount].map((r) => JSON.stringify(r.body))).size).toBe(
      1,
    );
  });
});
