import argon2 from "argon2";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { RATE_LIMITS, resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  cookieAttributes,
  cookieValue,
  createUser,
  errorOf,
  issuePaths,
  resetDatabase,
  setRegistrationOpen,
  userOf,
  VALID_PASSWORD,
} from "./setup/helpers.js";

/** An email and a password. A sign-up takes nothing else. */
const body = {
  email: "nadia@example.com",
  password: VALID_PASSWORD,
};

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

describe("POST /api/auth/register", () => {
  it("creates a student, sets the cookies and answers with the /me shape", async () => {
    const res = await request(app).post("/api/auth/register").send(body);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String) as string,
      // Nobody was asked for one, so there is none. Google's path fills it in.
      name: null,
      email: "nadia@example.com",
      avatarUrl: null,
      role: "STUDENT",
      emailVerified: false,
      // Brand new, so not yet.
      isEnrolled: false,
    });

    expect(cookieValue(res, "at")).toBeTruthy();
    expect(cookieValue(res, "rt")).toBeTruthy();
    expect(cookieValue(res, "did")).toBeTruthy();

    // No token anywhere in the body.
    expect(JSON.stringify(res.body)).not.toContain(cookieValue(res, "at"));
  });

  it("scopes and protects the cookies", async () => {
    const res = await request(app).post("/api/auth/register").send(body);

    expect(cookieAttributes(res, "at")).toEqual(
      expect.arrayContaining(["httponly", "samesite=lax", "path=/"]),
    );
    expect(cookieAttributes(res, "rt")).toEqual(
      expect.arrayContaining(["httponly", "samesite=lax", "path=/api/auth"]),
    );
    // Not in development, where localhost is plain http.
    expect(cookieAttributes(res, "at")).not.toContain("secure");
  });

  it("records the session with a readable device label", async () => {
    await request(app)
      .post("/api/auth/register")
      .set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120.0 Safari/537")
      .send(body);

    const session = await prisma.session.findFirstOrThrow();
    expect(session.deviceLabel).toBe("Chrome on macOS");
    expect(session.revokedAt).toBeNull();
    expect(session.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("refuses a duplicate email with 409, whatever the casing", async () => {
    await createUser({ email: "nadia@example.com" });

    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...body, email: "NADIA@Example.com " });

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("EMAIL_TAKEN");
  });

  it("rejects an invalid body", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: "not-an-email", password: "short" });

    expect(res.status).toBe(422);
    expect(errorOf(res).code).toBe("VALIDATION_FAILED");
    expect(issuePaths(res)).toEqual(expect.arrayContaining(["email", "password"]));
    expect(await prisma.user.count()).toBe(0);
  });

  it("rejects unknown keys instead of ignoring them", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...body, nickname: "whatever" });

    expect(res.status).toBe(422);
    expect(await prisma.user.count()).toBe(0);
  });

  it("never lets the request choose the role", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...body, role: "OWNER" });

    // `role` is an unknown key, so the strict schema refuses the whole body
    // rather than quietly dropping it.
    expect(res.status).toBe(422);
    expect(await prisma.user.count()).toBe(0);

    // And the ordinary path only ever makes a student.
    const ok = await request(app).post("/api/auth/register").send(body);
    expect(userOf(ok).role).toBe("STUDENT");
    expect(await prisma.user.count({ where: { role: "OWNER" } })).toBe(0);
  });

  it("refuses with 403 when the owner has closed sign-ups", async () => {
    await setRegistrationOpen(false);

    const res = await request(app).post("/api/auth/register").send(body);

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe("REGISTRATION_CLOSED");
    expect(await prisma.user.count()).toBe(0);
  });

  it("allows sign-ups again once they are reopened", async () => {
    await setRegistrationOpen(true);
    const res = await request(app).post("/api/auth/register").send(body);
    expect(res.status).toBe(201);
  });

  it("stores the password as an argon2id hash and never in plain text", async () => {
    await request(app).post("/api/auth/register").send(body);

    const user = await prisma.user.findUniqueOrThrow({
      where: { email: body.email },
    });
    const digest = user.passwordHash ?? "";

    expect(digest).toMatch(/^\$argon2id\$/);
    expect(digest).not.toContain(body.password);
    expect(await argon2.verify(digest, body.password)).toBe(true);
  });

  it("writes an audit entry", async () => {
    await request(app).post("/api/auth/register").send(body);

    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { action: "auth.register" },
    });
    expect(entry.targetType).toBe("User");
    expect(JSON.stringify(entry.meta)).not.toContain(body.password);
  });

  it("stops after five attempts on one email address", async () => {
    const email = "hammered@example.com";
    const { limit } = RATE_LIMITS.registerPerEmail;

    // The first takes the address; the rest answer 409. Either way they are
    // attempts on that address, and that is what is being counted.
    for (let attempt = 0; attempt < limit; attempt += 1) {
      const res = await request(app).post("/api/auth/register").send({ ...body, email });
      expect([201, 409]).toContain(res.status);
    }

    const blocked = await request(app).post("/api/auth/register").send({ ...body, email });

    expect(blocked.status).toBe(429);
    expect(errorOf(blocked).code).toBe("RATE_LIMITED");
  });

  it("lets a whole carrier's worth of different people sign up from one address", async () => {
    // The old per-IP limit was five, which behind Egyptian mobile CGNAT would
    // have turned away real students. Comfortably past it, all different
    // addresses, all fine.
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const res = await request(app)
        .post("/api/auth/register")
        .send({ ...body, email: `neighbour-${attempt}@example.com` });
      expect(res.status).toBe(201);
    }
  });

  it("still stops a flood from one address", async () => {
    const { limit } = RATE_LIMITS.registerPerIp;

    const codes: number[] = [];
    for (let attempt = 0; attempt <= limit; attempt += 1) {
      const res = await request(app)
        .post("/api/auth/register")
        .send({ ...body, email: `flood-${attempt}@example.com` });
      codes.push(res.status);
    }

    expect(codes.filter((code) => code === 429)).toHaveLength(1);
    expect(codes.at(-1)).toBe(429);
  });

  it("does not spend an address's attempts on a body with no email", async () => {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const res = await request(app).post("/api/auth/register").send({ password: "short" });
      expect(res.status).toBe(422);
    }

    // The per-email bucket was never touched, so a real sign-up still works.
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...body, email: "after-the-noise@example.com" });
    expect(res.status).toBe(201);
  });
});
