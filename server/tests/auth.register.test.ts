import argon2 from "argon2";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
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

const body = {
  name: "Nadia Hassan",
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
      name: "Nadia Hassan",
      email: "nadia@example.com",
      avatarUrl: null,
      role: "STUDENT",
      emailVerified: false,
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
      .send({ name: "A", email: "not-an-email", password: "short" });

    expect(res.status).toBe(422);
    expect(errorOf(res).code).toBe("VALIDATION_FAILED");
    expect(issuePaths(res)).toEqual(expect.arrayContaining(["name", "email", "password"]));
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

  it("stops after five attempts from one address", async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const res = await request(app)
        .post("/api/auth/register")
        .send({ ...body, email: `taken-${attempt}@example.com` });
      expect(res.status).toBe(201);
    }

    const blocked = await request(app)
      .post("/api/auth/register")
      .send({ ...body, email: "one-too-many@example.com" });

    expect(blocked.status).toBe(429);
    expect(errorOf(blocked).code).toBe("RATE_LIMITED");
  });
});
