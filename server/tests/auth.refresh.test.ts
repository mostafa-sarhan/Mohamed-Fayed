import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import { hashRefreshToken } from "../src/lib/auth/tokens.js";
import * as authService from "../src/modules/auth/services/auth/index.js";
import { CONCURRENT_REFRESH_GRACE_MS } from "../src/modules/auth/services/auth/index.js";
import {
  cookieHeader,
  cookieValue,
  createUser,
  errorOf,
  resetDatabase,
  userOf,
  VALID_PASSWORD,
} from "./setup/helpers.js";

type Session = { accessToken: string; refreshToken: string; userId: string };

async function signIn(email = "refresh@example.com"): Promise<Session> {
  await createUser({ email });
  const res = await request(app).post("/api/auth/login").send({ email, password: VALID_PASSWORD });
  return {
    accessToken: cookieValue(res, "at") ?? "",
    refreshToken: cookieValue(res, "rt") ?? "",
    userId: userOf(res).id,
  };
}

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

afterEach(() => {
  vi.useRealTimers();
});

/**
 * Moves the clock on without touching timers. Faking only Date leaves the
 * database driver's own timers alone, which would otherwise hang every query.
 */
function advance(ms: number): void {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(Date.now() + ms));
}

describe("POST /api/auth/refresh", () => {
  it("issues a new pair and keeps the same session row", async () => {
    const first = await signIn();
    const sessionBefore = await prisma.session.findFirstOrThrow();

    const res = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookieHeader({ rt: first.refreshToken }));

    expect(res.status).toBe(200);
    expect(userOf(res).id).toBe(first.userId);

    const rotated = cookieValue(res, "rt");
    expect(rotated).toBeTruthy();
    expect(rotated).not.toBe(first.refreshToken);
    expect(cookieValue(res, "at")).toBeTruthy();

    // Same session, new secret.
    const sessionAfter = await prisma.session.findFirstOrThrow();
    expect(sessionAfter.id).toBe(sessionBefore.id);
    expect(sessionAfter.refreshTokenHash).not.toBe(sessionBefore.refreshTokenHash);
    expect(sessionAfter.previousRefreshTokenHash).toBe(sessionBefore.refreshTokenHash);
    expect(await prisma.session.count()).toBe(1);
  });

  it("gives a working access token", async () => {
    const first = await signIn();

    const refreshed = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookieHeader({ rt: first.refreshToken }));

    const me = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieHeader({ at: cookieValue(refreshed, "at") }));

    expect(me.status).toBe(200);
    expect(userOf(me).id).toBe(first.userId);
  });

  it("refuses when no refresh cookie is sent", async () => {
    const res = await request(app).post("/api/auth/refresh");

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("UNAUTHENTICATED");
  });

  it("refuses a refresh token that was never issued", async () => {
    const res = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookieHeader({ rt: "made-up-token" }));

    expect(res.status).toBe(401);
  });

  it("revokes the whole session when an already-rotated token comes back later", async () => {
    const first = await signIn();

    // The legitimate rotation.
    const rotated = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookieHeader({ rt: first.refreshToken }));
    expect(rotated.status).toBe(200);

    // Past the window where two tabs racing would explain it.
    advance(CONCURRENT_REFRESH_GRACE_MS + 1000);

    // The replay: the token that was retired half a minute ago.
    const replay = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookieHeader({ rt: first.refreshToken }));

    expect(replay.status).toBe(401);

    const session = await prisma.session.findFirstOrThrow();
    expect(session.revokedAt).not.toBeNull();
    expect(session.revokeReason).toBe("refresh_reuse");

    // And the token the real browser is holding is dead too.
    const afterRevoke = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookieHeader({ rt: cookieValue(rotated, "rt") }));
    expect(afterRevoke.status).toBe(401);

    const entry = await prisma.auditLog.findFirst({
      where: { action: "auth.refresh_reuse" },
    });
    expect(entry).not.toBeNull();
  });

  it("lets two tabs refresh at the same moment without ending the session", async () => {
    const first = await signIn();
    const before = await prisma.session.findFirstOrThrow();

    // Both in flight with the same cookie, as two tabs waking together do.
    const [a, b] = await Promise.all([
      request(app)
        .post("/api/auth/refresh")
        .set("Cookie", cookieHeader({ rt: first.refreshToken })),
      request(app)
        .post("/api/auth/refresh")
        .set("Cookie", cookieHeader({ rt: first.refreshToken })),
    ]);

    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(userOf(a).id).toBe(first.userId);
    expect(userOf(b).id).toBe(first.userId);

    const after = await prisma.session.findFirstOrThrow();
    expect(after.id).toBe(before.id);
    expect(after.revokedAt).toBeNull();

    // Exactly one rotation: the retired hash is the token both of them sent,
    // not a second new one.
    expect(after.previousRefreshTokenHash).toBe(before.refreshTokenHash);
    expect(after.refreshTokenHash).not.toBe(before.refreshTokenHash);
    expect(after.rotatedAt).not.toBeNull();

    // And only the winner handed out a new refresh token.
    const issued = [cookieValue(a, "rt"), cookieValue(b, "rt")].filter(Boolean);
    expect(issued).toHaveLength(1);

    // Both got a usable access token.
    for (const res of [a, b]) {
      const me = await request(app)
        .get("/api/auth/me")
        .set("Cookie", cookieHeader({ at: cookieValue(res, "at") }));
      expect(me.status).toBe(200);
    }

    // No replay was recorded.
    expect(await prisma.auditLog.count({ where: { action: "auth.refresh_reuse" } })).toBe(0);
  });

  it("lets only one of two interleaved rotations win", async () => {
    const first = await signIn();
    const before = await prisma.session.findFirstOrThrow();

    // Straight at the service, where both calls genuinely interleave: each
    // reads the session before either writes. Over HTTP the second request
    // lands after the first has committed, so that path never reaches the
    // write race this guards.
    const context = {
      device: { id: "device", label: "Test" },
      origin: { ip: "127.0.0.1", userAgent: "test" },
    };

    const results = await Promise.all([
      authService.refresh(first.refreshToken, context),
      authService.refresh(first.refreshToken, context),
    ]);

    // Exactly one rotation happened, so exactly one new refresh token exists.
    const issued = results.map((r) => r.refreshToken).filter((t) => t !== undefined);
    expect(issued).toHaveLength(1);

    const after = await prisma.session.findFirstOrThrow();
    expect(after.revokedAt).toBeNull();
    expect(after.previousRefreshTokenHash).toBe(before.refreshTokenHash);

    // And the token that was handed out is the one the database considers
    // current — not an orphan left behind by a second write.
    expect(hashRefreshToken(issued[0] ?? "")).toBe(after.refreshTokenHash);
  });

  it("keeps the session alive when a retry arrives inside the grace window", async () => {
    const first = await signIn();

    const rotated = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookieHeader({ rt: first.refreshToken }));
    expect(rotated.status).toBe(200);

    // The same cookie again, a moment later: a retry over a slow connection.
    advance(CONCURRENT_REFRESH_GRACE_MS - 1000);

    const retry = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookieHeader({ rt: first.refreshToken }));

    expect(retry.status).toBe(200);
    expect(cookieValue(retry, "at")).toBeTruthy();
    // No second rotation, so no new refresh token.
    expect(cookieValue(retry, "rt")).toBeUndefined();

    const session = await prisma.session.findFirstOrThrow();
    expect(session.revokedAt).toBeNull();

    // The token the browser actually holds still works.
    const next = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookieHeader({ rt: cookieValue(rotated, "rt") }));
    expect(next.status).toBe(200);
  });

  it("does not resurrect a session that was revoked inside the window", async () => {
    const first = await signIn();

    await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookieHeader({ rt: first.refreshToken }));
    await prisma.session.updateMany({ data: { revokedAt: new Date(), revokeReason: "logout" } });

    const res = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookieHeader({ rt: first.refreshToken }));

    expect(res.status).toBe(401);
  });

  it("refuses a token belonging to a revoked session", async () => {
    const first = await signIn();
    await prisma.session.updateMany({
      data: { revokedAt: new Date(), revokeReason: "test" },
    });

    const res = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookieHeader({ rt: first.refreshToken }));

    expect(res.status).toBe(401);
  });

  it("refuses a token belonging to an expired session", async () => {
    const first = await signIn();
    await prisma.session.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const res = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookieHeader({ rt: first.refreshToken }));

    expect(res.status).toBe(401);
  });
});
