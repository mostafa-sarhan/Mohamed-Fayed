import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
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

async function signIn(email = "logout@example.com") {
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

describe("POST /api/auth/logout", () => {
  it("revokes the session and clears the cookies", async () => {
    const session = await signIn();

    const res = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", cookieHeader({ at: session.accessToken, rt: session.refreshToken }));

    expect(res.status).toBe(204);
    expect(res.body).toEqual({});

    const row = await prisma.session.findFirstOrThrow();
    expect(row.revokedAt).not.toBeNull();
    expect(row.revokeReason).toBe("logout");

    // Both credentials are told to expire; the device id is left in place.
    expect(cookieValue(res, "at")).toBeUndefined();
    expect(cookieValue(res, "rt")).toBeUndefined();
  });

  it("makes the access token stop working, even though it has not expired", async () => {
    const session = await signIn();

    const before = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieHeader({ at: session.accessToken }));
    expect(before.status).toBe(200);

    await request(app)
      .post("/api/auth/logout")
      .set("Cookie", cookieHeader({ rt: session.refreshToken }));

    const after = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieHeader({ at: session.accessToken }));

    expect(after.status).toBe(401);
    expect(errorOf(after).code).toBe("UNAUTHENTICATED");
  });

  it("works on the refresh cookie alone, with no access token", async () => {
    const session = await signIn();

    const res = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", cookieHeader({ rt: session.refreshToken }));

    expect(res.status).toBe(204);
    const row = await prisma.session.findFirstOrThrow();
    expect(row.revokeReason).toBe("logout");
  });

  it("retires the refresh token too", async () => {
    const session = await signIn();

    await request(app)
      .post("/api/auth/logout")
      .set("Cookie", cookieHeader({ rt: session.refreshToken }));

    const res = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookieHeader({ rt: session.refreshToken }));

    expect(res.status).toBe(401);
  });

  it("answers 204 with no cookies at all", async () => {
    const res = await request(app).post("/api/auth/logout");
    expect(res.status).toBe(204);
  });

  it("writes an audit entry", async () => {
    const session = await signIn();

    await request(app)
      .post("/api/auth/logout")
      .set("Cookie", cookieHeader({ rt: session.refreshToken }));

    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { action: "auth.logout" },
    });
    expect(entry.actorId).toBe(session.userId);
  });
});
