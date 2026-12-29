import { UserStatus } from "@prisma/client";
import { SignJWT } from "jose";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  cookieHeader,
  cookieValue,
  createUser,
  errorOf,
  resetDatabase,
  userOf,
  VALID_PASSWORD,
} from "./setup/helpers.js";

const signingKey = new TextEncoder().encode(env.JWT_SECRET);

/** A token signed with the real key, so only the claims under test differ. */
async function mintToken(sub: string, sid: string, expiresAt: string | Date): Promise<string> {
  return new SignJWT({ sid })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(signingKey);
}

async function signIn(email: string): Promise<{ accessToken: string; userId: string }> {
  await createUser({ email });
  const res = await request(app).post("/api/auth/login").send({ email, password: VALID_PASSWORD });
  return {
    accessToken: cookieValue(res, "at") ?? "",
    userId: userOf(res).id,
  };
}

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

describe("GET /api/auth/me", () => {
  it("answers with the user behind a valid session", async () => {
    const { accessToken, userId } = await signIn("me@example.com");

    const res = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieHeader({ at: accessToken }));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: userId,
      name: "Test Student",
      email: "me@example.com",
      avatarUrl: null,
      role: "STUDENT",
      emailVerified: false,
      isEnrolled: false,
    });
  });

  it("reads the role from the database, not from the token", async () => {
    const { accessToken, userId } = await signIn("promoted@example.com");

    // Change the row after the token was minted. The token says nothing about
    // the role, so the next request must see the new one.
    await prisma.user.update({
      where: { id: userId },
      data: { name: "Renamed", role: "OWNER" },
    });

    const res = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieHeader({ at: accessToken }));

    expect(userOf(res).name).toBe("Renamed");
    expect(userOf(res).role).toBe("OWNER");
  });

  it("refuses with no cookie at all", async () => {
    const res = await request(app).get("/api/auth/me");

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("UNAUTHENTICATED");
  });

  it("refuses a token whose signature was altered", async () => {
    const { accessToken } = await signIn("tamper@example.com");

    // The first character of the signature, which carries six significant
    // bits. The last one carries two, so changing it can decode to the very
    // same bytes and leave the signature valid.
    const [header, payload, signature = ""] = accessToken.split(".");
    const altered = `${header}.${payload}.${signature[0] === "a" ? "b" : "a"}${signature.slice(1)}`;

    const res = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieHeader({ at: altered }));

    expect(altered).not.toBe(accessToken);
    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("UNAUTHENTICATED");
  });

  it("refuses a token whose claims were edited", async () => {
    const victim = await createUser({ email: "victim-claims@example.com" });
    const { accessToken } = await signIn("attacker-claims@example.com");

    // Rewrite the subject to someone else and keep the original signature:
    // the attack the signature exists to stop.
    const [header, payload, signature] = accessToken.split(".");
    const claims = JSON.parse(Buffer.from(payload ?? "", "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
    claims.sub = victim.id;
    const forgedPayload = Buffer.from(JSON.stringify(claims), "utf8").toString("base64url");

    const res = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieHeader({ at: `${header}.${forgedPayload}.${signature}` }));

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("UNAUTHENTICATED");
  });

  it("refuses a token signed with the wrong key", async () => {
    const user = await createUser({ email: "forged@example.com" });
    const session = await prisma.session.create({
      data: {
        userId: user.id,
        deviceId: "device",
        deviceLabel: "Test",
        refreshTokenHash: "hash-wrong-key-test",
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    const forged = await new SignJWT({ sid: session.id })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(new Date(Date.now() + 60_000))
      .sign(new TextEncoder().encode("a-different-secret-that-is-long-enough-32"));

    const res = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieHeader({ at: forged }));

    expect(res.status).toBe(401);
  });

  it("refuses an unsigned token", async () => {
    const res = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieHeader({ at: "not.a.jwt" }));

    expect(res.status).toBe(401);
  });

  it("refuses an expired token", async () => {
    const user = await createUser({ email: "expired@example.com" });
    const session = await prisma.session.create({
      data: {
        userId: user.id,
        deviceId: "device",
        deviceLabel: "Test",
        refreshTokenHash: "hash-expired-token-test",
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    const expired = await mintToken(user.id, session.id, new Date(Date.now() - 1000));

    const res = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieHeader({ at: expired }));

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("UNAUTHENTICATED");
  });

  it("refuses a token for a revoked session", async () => {
    const { accessToken, userId } = await signIn("revoked@example.com");

    await prisma.session.updateMany({
      where: { userId },
      data: { revokedAt: new Date(), revokeReason: "test" },
    });

    const res = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieHeader({ at: accessToken }));

    expect(res.status).toBe(401);
  });

  it("refuses a token whose session belongs to somebody else", async () => {
    const victim = await createUser({ email: "victim@example.com" });
    const attacker = await createUser({ email: "attacker@example.com" });

    const victimSession = await prisma.session.create({
      data: {
        userId: victim.id,
        deviceId: "device",
        deviceLabel: "Test",
        refreshTokenHash: "hash-cross-user-test",
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    // A correctly signed token, but one that pairs the attacker with the
    // victim's session.
    const crossed = await mintToken(attacker.id, victimSession.id, new Date(Date.now() + 60_000));

    const res = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieHeader({ at: crossed }));

    expect(res.status).toBe(401);
  });

  it("refuses, and revokes the session, once the account is suspended", async () => {
    const { accessToken, userId } = await signIn("suspended@example.com");

    await prisma.user.update({
      where: { id: userId },
      data: { status: UserStatus.SUSPENDED },
    });

    const res = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieHeader({ at: accessToken }));

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe("ACCOUNT_SUSPENDED");

    const session = await prisma.session.findFirstOrThrow({
      where: { userId },
    });
    expect(session.revokedAt).not.toBeNull();
    expect(session.revokeReason).toBe("suspended");
  });
});
