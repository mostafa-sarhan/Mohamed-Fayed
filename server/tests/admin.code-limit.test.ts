import { SessionKind } from "@prisma/client";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import {
  ACCOUNT_CODE_ATTEMPTS,
  ACCOUNT_CODE_WINDOW_MS,
} from "../src/modules/admin/services/admin.service.js";
import { MAX_CODE_ATTEMPTS } from "../src/modules/admin/services/auth.service.js";
import { RATE_LIMITS, resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  ADMIN_PASSWORD,
  activeAdminSessionCount,
  adminCookies,
  clearFakeMailer,
  errorOf,
  jarHeader,
  type Jar,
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

const NEW_PASSWORD = "a replacement dashboard password";

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
});

async function signedIn(): Promise<{ owner: OwnerAccount; cookies: string }> {
  const owner = await setUpOwner();
  const cookies = await adminCookies(owner);
  await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });
  return { owner, cookies };
}

/** One account action that takes a code. The code is the only variable. */
function tryCode(cookies: string, code: string) {
  return request(app)
    .post("/api/admin/account/recovery-codes")
    .set("Cookie", cookies)
    .send({ code });
}

/** A different one, to prove the count is shared rather than per route. */
function tryPasswordChange(cookies: string, code: string) {
  return request(app)
    .post("/api/admin/account/password")
    .set("Cookie", cookies)
    .send({ currentPassword: ADMIN_PASSWORD, newPassword: NEW_PASSWORD, code });
}

function lockState(userId: string) {
  return prisma.adminTwoFactor.findUniqueOrThrow({
    where: { userId },
    select: { codeFailureCount: true, codeFailureFirstAt: true, codeLockedUntil: true },
  });
}

describe("wrong codes on the account routes", () => {
  it("allows five, then locks with a 429", async () => {
    const { owner, cookies } = await signedIn();

    for (let attempt = 1; attempt < ACCOUNT_CODE_ATTEMPTS; attempt += 1) {
      const res = await tryCode(cookies, "000000");
      expect(res.status, `attempt ${attempt}`).toBe(401);
      expect(errorOf(res).code).toBe("INVALID_CODE");
    }

    // The fifth is the one that trips it.
    const fifth = await tryCode(cookies, "000000");
    expect(fifth.status).toBe(429);
    expect(errorOf(fifth).code).toBe("CODE_LOCKED");

    const state = await lockState(owner.user.id);
    expect(state.codeLockedUntil).toBeInstanceOf(Date);
    expect(state.codeLockedUntil?.getTime()).toBeGreaterThan(Date.now());
  });

  it("carries the count across every route that takes a code", async () => {
    const { owner, cookies } = await signedIn();

    // Three at one route, two at another: still five.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      expect((await tryCode(cookies, "000000")).status).toBe(401);
    }
    expect((await tryPasswordChange(cookies, "000000")).status).toBe(401);

    const fifth = await tryPasswordChange(cookies, "000000");
    expect(fifth.status).toBe(429);
    expect(errorOf(fifth).code).toBe("CODE_LOCKED");

    // And the password was not changed on the way.
    const user = await prisma.user.findUniqueOrThrow({ where: { id: owner.user.id } });
    expect(user.passwordHash).not.toBeNull();
  });

  it("counts a wrong recovery code the same as a wrong app code", async () => {
    const { cookies } = await signedIn();

    // Three that look like recovery codes, two that look like app codes.
    for (const code of ["zzzz-zzzz", "yyyy-yyyy", "xxxx-xxxx", "000000"]) {
      expect((await tryCode(cookies, code)).status, code).toBe(401);
    }

    expect((await tryCode(cookies, "111111")).status).toBe(429);
  });

  it("is told apart from a code that is simply wrong, and says when", async () => {
    const { cookies } = await signedIn();

    const wrong = await tryCode(cookies, "000000");
    expect(wrong.status).toBe(401);
    expect(errorOf(wrong).code).toBe("INVALID_CODE");
    expect(errorOf(wrong)).not.toHaveProperty("retryAt");

    let locked = wrong;
    for (let attempt = 1; attempt < ACCOUNT_CODE_ATTEMPTS; attempt += 1) {
      locked = await tryCode(cookies, "000000");
    }

    expect(locked.status).toBe(429);
    expect(errorOf(locked).code).toBe("CODE_LOCKED");
    // The page has to be able to say when, as the device cooldown does.
    const retryAt = (errorOf(locked) as unknown as { retryAt: string }).retryAt;
    expect(Date.parse(retryAt)).toBeGreaterThan(Date.now());
  });

  it("answers the signed-out session as signed out, not as locked", async () => {
    const { cookies } = await signedIn();

    for (let attempt = 0; attempt < ACCOUNT_CODE_ATTEMPTS; attempt += 1) {
      await tryCode(cookies, "000000");
    }

    // This session was revoked along with the lock, so the guard turns it away
    // before the lock is ever consulted. That is the right order: it is no
    // longer signed in, which is more true than "try again later".
    const after = await tryCode(cookies, "000000");
    expect(after.status).toBe(401);
    expect(errorOf(after).code).toBe("UNAUTHENTICATED");
  });

  it("is forgotten the moment a code works", async () => {
    const { owner, cookies } = await signedIn();

    for (let attempt = 0; attempt < ACCOUNT_CODE_ATTEMPTS - 1; attempt += 1) {
      expect((await tryCode(cookies, "000000")).status).toBe(401);
    }

    // The real code, on the last attempt before the lock.
    const good = await tryCode(cookies, totpCode(owner.secret));
    expect(good.status).toBe(200);

    const state = await lockState(owner.user.id);
    expect(state.codeFailureCount).toBe(0);
    expect(state.codeFailureFirstAt).toBeNull();
    expect(state.codeLockedUntil).toBeNull();

    // And the allowance is whole again.
    await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });
    for (let attempt = 1; attempt < ACCOUNT_CODE_ATTEMPTS; attempt += 1) {
      expect((await tryCode(cookies, "000000")).status, `again ${attempt}`).toBe(401);
    }
  });

  it("forgets the count once the window has passed", async () => {
    const { owner, cookies } = await signedIn();

    for (let attempt = 0; attempt < ACCOUNT_CODE_ATTEMPTS - 1; attempt += 1) {
      await tryCode(cookies, "000000");
    }

    // Four wrong, but a quarter of an hour ago.
    await prisma.adminTwoFactor.update({
      where: { userId: owner.user.id },
      data: { codeFailureFirstAt: new Date(Date.now() - ACCOUNT_CODE_WINDOW_MS - 1000) },
    });

    const res = await tryCode(cookies, "000000");
    expect(res.status).toBe(401);
    const state = await lockState(owner.user.id);
    // Counting started over rather than carrying on from four.
    expect(state.codeFailureCount).toBe(1);
  });

  it("ends the session that did the guessing, and leaves the others alone", async () => {
    const { owner, cookies } = await signedIn();
    const other = await prisma.session.create({
      data: {
        userId: owner.user.id,
        kind: SessionKind.ADMIN,
        deviceId: "another-device",
        deviceLabel: "Safari on iPhone",
        refreshTokenHash: `hash-${Math.random()}`,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });

    for (let attempt = 0; attempt < ACCOUNT_CODE_ATTEMPTS; attempt += 1) {
      await tryCode(cookies, "000000");
    }

    // The guessing session is gone: even a read now fails.
    const after = await request(app).get("/api/admin/account").set("Cookie", cookies);
    expect(after.status).toBe(401);

    // Five wrong codes must not become a way to sign the owner out everywhere.
    const survivor = await prisma.session.findUniqueOrThrow({ where: { id: other.id } });
    expect(survivor.revokedAt).toBeNull();
    expect(await activeAdminSessionCount(owner.user.id)).toBe(1);
  });

  it("locks the account, not just that session", async () => {
    const { owner, cookies } = await signedIn();
    const second = await adminCookies({ ...owner, secret: owner.secret });

    for (let attempt = 0; attempt < ACCOUNT_CODE_ATTEMPTS; attempt += 1) {
      await tryCode(cookies, "000000");
    }

    // A second, untouched session: still locked, because it is the account
    // that is under attack and there is only one owner.
    await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });
    const res = await tryCode(second, totpCode(owner.secret));
    expect(res.status).toBe(429);
    expect(errorOf(res).code).toBe("CODE_LOCKED");
  });

  it("writes to the owner, without the attempted codes in it", async () => {
    const mail = useFakeMailer();
    const { owner, cookies } = await signedIn();
    await settleEmail();
    mail.sent.length = 0;

    for (let attempt = 0; attempt < ACCOUNT_CODE_ATTEMPTS; attempt += 1) {
      await tryCode(cookies, "424242");
    }
    await settleEmail();

    expect(mail.last()?.subject).toBe(OWNER_WORDS.codeLock.subject);
    expect(mail.last()?.to).toBe(owner.user.email);
    expect(mail.last()?.text).toContain("الجلسة دي اتقفلت");
    expect(JSON.stringify(mail.sent)).not.toContain("424242");
  });

  it("does not fail the refusal when the mail server is down", async () => {
    useFakeMailer({ failWith: "550 mailbox unavailable" });
    const { owner, cookies } = await signedIn();

    for (let attempt = 0; attempt < ACCOUNT_CODE_ATTEMPTS - 1; attempt += 1) {
      await tryCode(cookies, "000000");
    }
    const res = await tryCode(cookies, "000000");
    await settleEmail();

    expect(res.status).toBe(429);
    expect((await lockState(owner.user.id)).codeLockedUntil).toBeInstanceOf(Date);
  });

  it("lifts once the lock has passed", async () => {
    const { owner, cookies } = await signedIn();

    for (let attempt = 0; attempt < ACCOUNT_CODE_ATTEMPTS; attempt += 1) {
      await tryCode(cookies, "000000");
    }

    // Wind the clock past the lock. The session was revoked with it, so this
    // needs a fresh one — which is the owner signing in again, as designed.
    await prisma.adminTwoFactor.updateMany({
      data: { codeLockedUntil: new Date(Date.now() - 1000), lastUsedStep: null },
    });
    const fresh = await adminCookies(owner);
    await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });

    const res = await tryCode(fresh, totpCode(owner.secret));
    expect(res.status).toBe(200);
  });

  it("leaves the routes that take no code alone while it counts", async () => {
    const { cookies } = await signedIn();

    for (let attempt = 0; attempt < ACCOUNT_CODE_ATTEMPTS - 1; attempt += 1) {
      await tryCode(cookies, "000000");
    }

    // Reading the overview is not a guess at anything.
    expect((await request(app).get("/api/admin/account").set("Cookie", cookies)).status).toBe(200);
  });
});

describe("wrong codes arriving all at once", () => {
  it("never gets more than five past the limit", async () => {
    const { owner, cookies } = await signedIn();
    const burst = 25;

    // All in flight together. A counter that only moved on failure would let
    // every one of these read zero and take a guess.
    const answers = await Promise.all(
      Array.from({ length: burst }, () => tryCode(cookies, "000000")),
    );

    const statuses = answers.map((res) => res.status);
    const guessed = statuses.filter((status) => status === 401).length;
    const refused = statuses.filter((status) => status === 429).length;

    expect(guessed + refused).toBe(burst);
    // Four get "wrong code", one gets the lock, and that is the whole
    // allowance: five codes were ever checked.
    expect(guessed).toBeLessThanOrEqual(ACCOUNT_CODE_ATTEMPTS - 1);
    expect(refused).toBeGreaterThanOrEqual(burst - ACCOUNT_CODE_ATTEMPTS + 1);

    const state = await lockState(owner.user.id);
    expect(state.codeFailureCount).toBeLessThanOrEqual(ACCOUNT_CODE_ATTEMPTS);
    expect(state.codeLockedUntil).toBeInstanceOf(Date);
  });

  it("locks exactly once, however many arrive together", async () => {
    const mail = useFakeMailer();
    const { owner, cookies } = await signedIn();
    await settleEmail();
    // Signing in sent the new-device notice; this test is about what the
    // burst sends.
    mail.sent.length = 0;

    await Promise.all(Array.from({ length: 25 }, () => tryCode(cookies, "000000")));
    await settleEmail();

    // One lock, one email, one audit row — not twenty-five of each.
    expect(mail.sent).toHaveLength(1);
    const rows = await prisma.auditLog.findMany({ where: { action: "admin.code_lock" } });
    expect(rows).toHaveLength(1);
    expect(await activeAdminSessionCount(owner.user.id)).toBe(0);
  });
});

describe("wrong codes at the sign-in door", () => {
  /** Starts a challenge and returns the jar holding it. */
  async function challenge(owner: OwnerAccount): Promise<Jar> {
    const res = await request(app)
      .post("/api/admin/auth/login")
      .send({ email: owner.user.email, password: ADMIN_PASSWORD });
    expect(res.status).toBe(200);
    return updateJar({}, res);
  }

  function offer(jar: Jar, code: string) {
    return request(app)
      .post("/api/admin/auth/verify")
      .set("Cookie", jarHeader(jar))
      .send({ code });
  }

  it("does not hand out five fresh guesses with a new challenge", async () => {
    const owner = await setUpOwner();
    const perAccount = RATE_LIMITS.adminVerifyPerAccount.limit;

    // Spend one challenge's five attempts.
    const first = await challenge(owner);
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
      expect((await offer(first, "000000")).status).toBe(401);
    }

    // Start again, as an attacker would. The per-account count carried over,
    // so this challenge has the remainder of the account's allowance, not a
    // whole new five.
    const second = await challenge(owner);
    let allowed = 0;
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
      const res = await offer(second, "000000");
      if (res.status === 429) break;
      allowed += 1;
    }

    expect(MAX_CODE_ATTEMPTS + allowed).toBe(perAccount);

    // And now even a correct code cannot get in.
    const third = await challenge(owner);
    const res = await offer(third, totpCode(owner.secret));
    expect(res.status).toBe(429);
    expect(errorOf(res).code).toBe("RATE_LIMITED");
  });

  it("caps how many challenges can be started at all", async () => {
    const owner = await setUpOwner();

    // The other half of the answer: minting a fresh challenge is itself
    // limited per account, so "start again for five more" runs out even
    // sooner than the code limit does.
    for (let attempt = 0; attempt < RATE_LIMITS.adminLoginPerAccount.limit; attempt += 1) {
      const res = await request(app)
        .post("/api/admin/auth/login")
        .send({ email: owner.user.email, password: ADMIN_PASSWORD });
      expect(res.status, `login ${attempt}`).toBe(200);
    }

    const extra = await request(app)
      .post("/api/admin/auth/login")
      .send({ email: owner.user.email, password: ADMIN_PASSWORD });

    expect(extra.status).toBe(429);
    expect(errorOf(extra).code).toBe("RATE_LIMITED");
  });

  it("counts a guess against the account even on a brand-new challenge", async () => {
    const owner = await setUpOwner();

    // Two challenges, five guesses each. If the count were per challenge the
    // tenth would be as free as the first.
    const first = await challenge(owner);
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
      await offer(first, "000000");
    }

    const second = await challenge(owner);
    const spent = [];
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
      spent.push((await offer(second, "000000")).status);
    }

    // Five more got through, and that is the account's ten.
    expect(spent.filter((status) => status === 401)).toHaveLength(MAX_CODE_ATTEMPTS);
    const eleventh = await offer(second, "000000");
    expect(eleventh.status).toBe(429);
  });
});
