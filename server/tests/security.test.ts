import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import { createUser, errorOf, resetDatabase, VALID_PASSWORD } from "./setup/helpers.js";

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

describe("origin check", () => {
  it("rejects a write from another origin", async () => {
    await createUser({ email: "origin@example.com" });

    const res = await request(app)
      .post("/api/auth/login")
      .set("Origin", "https://evil.example")
      .send({ email: "origin@example.com", password: VALID_PASSWORD });

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe("ORIGIN_NOT_ALLOWED");
    // The handler never ran.
    expect(await prisma.session.count()).toBe(0);
  });

  it("allows a write from the site's own origin", async () => {
    await createUser({ email: "origin@example.com" });

    const res = await request(app)
      .post("/api/auth/login")
      .set("Origin", env.CLIENT_ORIGIN)
      .send({ email: "origin@example.com", password: VALID_PASSWORD });

    expect(res.status).toBe(200);
  });

  it("allows a write with no Origin header, as curl sends", async () => {
    await createUser({ email: "origin@example.com" });

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "origin@example.com", password: VALID_PASSWORD });

    expect(res.status).toBe(200);
  });

  it("leaves reads alone", async () => {
    const res = await request(app).get("/api/health").set("Origin", "https://evil.example");
    expect(res.status).toBe(200);
  });
});

describe("hardening", () => {
  it("does not advertise Express", async () => {
    const res = await request(app).get("/api/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("sends the headers helmet adds", async () => {
    const res = await request(app).get("/api/health");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("refuses a body over the limit", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({
        name: "A".repeat(200_000),
        email: "big@example.com",
        password: VALID_PASSWORD,
      });

    expect(res.status).toBe(413);
    expect(errorOf(res).code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("refuses a body that is not JSON, without a stack trace", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .set("Content-Type", "application/json")
      .send("{ not json");

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("MALFORMED_JSON");
    expect(JSON.stringify(res.body)).not.toContain("node_modules");
  });

  it("keeps the health check honest", async () => {
    const res = await request(app).get("/api/health");
    expect(res.body).toEqual({ ok: true, db: true });
  });

  it("answers an unknown route in the standard error shape", async () => {
    const res = await request(app).get("/api/nope");

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe("NOT_FOUND");
  });
});
