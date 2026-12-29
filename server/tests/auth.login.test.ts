import { Role, UserStatus } from "@prisma/client";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  cookieValue,
  createUser,
  errorOf,
  resetDatabase,
  VALID_PASSWORD,
} from "./setup/helpers.js";

const EMAIL = "student@example.com";

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

describe("POST /api/auth/login", () => {
  it("signs a student in and sets the cookies", async () => {
    const user = await createUser({ email: EMAIL, name: "Omar Said" });

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: " Student@Example.COM ", password: VALID_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: user.id,
      name: "Omar Said",
      email: EMAIL,
      avatarUrl: null,
      role: "STUDENT",
      emailVerified: false,
      // No enrolment, so the browser knows to offer the course rather than
      // the lessons — without a second request before the first paint.
      isEnrolled: false,
    });
    expect(cookieValue(res, "at")).toBeTruthy();
    expect(cookieValue(res, "rt")).toBeTruthy();
  });

  it("records lastLoginAt and a session", async () => {
    const user = await createUser({ email: EMAIL });
    expect(user.lastLoginAt).toBeNull();

    await request(app).post("/api/auth/login").send({ email: EMAIL, password: VALID_PASSWORD });

    const after = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(after.lastLoginAt).not.toBeNull();
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(1);
  });

  it("rejects a wrong password with 401", async () => {
    await createUser({ email: EMAIL });

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: EMAIL, password: "not the password" });

    expect(res.status).toBe(401);
    expect(errorOf(res)).toEqual({
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password",
    });
  });

  it("answers an unknown email exactly as it answers a wrong password", async () => {
    await createUser({ email: EMAIL });

    const wrongPassword = await request(app)
      .post("/api/auth/login")
      .send({ email: EMAIL, password: "not the password" });

    const unknownEmail = await request(app)
      .post("/api/auth/login")
      .send({ email: "nobody@example.com", password: VALID_PASSWORD });

    expect(unknownEmail.status).toBe(wrongPassword.status);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it("rejects an account that has no password", async () => {
    await createUser({ email: EMAIL, password: null });

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: EMAIL, password: VALID_PASSWORD });

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("INVALID_CREDENTIALS");
  });

  it("tells a suspended account why, but only once the password is right", async () => {
    await createUser({ email: EMAIL, status: UserStatus.SUSPENDED });

    const wrongPassword = await request(app)
      .post("/api/auth/login")
      .send({ email: EMAIL, password: "not the password" });
    expect(wrongPassword.status).toBe(401);

    const rightPassword = await request(app)
      .post("/api/auth/login")
      .send({ email: EMAIL, password: VALID_PASSWORD });
    expect(rightPassword.status).toBe(403);
    expect(errorOf(rightPassword).code).toBe("ACCOUNT_SUSPENDED");

    // Suspended means no session, even with the right password.
    expect(await prisma.session.count()).toBe(0);
  });

  it("refuses the owner here, with the invalid-credentials answer", async () => {
    await createUser({ email: "owner@example.com", role: Role.OWNER });

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "owner@example.com", password: VALID_PASSWORD });

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("INVALID_CREDENTIALS");
    expect(await prisma.session.count()).toBe(0);
  });

  it("logs a failure without the password", async () => {
    await createUser({ email: EMAIL });

    await request(app).post("/api/auth/login").send({ email: EMAIL, password: "hunter2" });

    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { action: "auth.login_failed" },
    });
    expect(JSON.stringify(entry.meta)).not.toContain("hunter2");
    expect(JSON.stringify(entry.meta)).toContain(EMAIL);
  });

  it("stops after five attempts on one email", async () => {
    await createUser({ email: EMAIL });

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: EMAIL, password: "wrong" });
      expect(res.status).toBe(401);
    }

    const blocked = await request(app)
      .post("/api/auth/login")
      .send({ email: EMAIL, password: VALID_PASSWORD });

    expect(blocked.status).toBe(429);
    expect(errorOf(blocked).code).toBe("RATE_LIMITED");
  });
});
