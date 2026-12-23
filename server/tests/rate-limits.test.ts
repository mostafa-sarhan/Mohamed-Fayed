import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { RATE_LIMITS, resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  cookieHeader,
  cookieValue,
  createUser,
  errorOf,
  resetDatabase,
  VALID_PASSWORD,
} from "./setup/helpers.js";

/**
 * These are about *who* a limit counts against, not about the numbers.
 *
 * Most of our students are behind Egyptian mobile CGNAT, where thousands of
 * people share one public address. Every test here is the same question asked
 * a different way: does one person's behaviour cost their neighbours anything?
 */

const EMAIL = "limits@example.com";

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

/** Signs in from a named device and returns its refresh cookie. */
async function signIn(deviceId: string, email = EMAIL): Promise<string> {
  const res = await request(app)
    .post("/api/auth/login")
    .set("Cookie", cookieHeader({ did: deviceId }))
    .send({ email, password: VALID_PASSWORD });

  expect(res.status).toBe(200);
  return cookieValue(res, "rt") ?? "";
}

const refreshWith = (token: string) =>
  request(app).post("/api/auth/refresh").set("Cookie", cookieHeader({ rt: token }));

describe("refreshing", () => {
  it("lets many different sessions behind one address all refresh", async () => {
    // The owner is exempt from the two-device limit, which is what makes it
    // possible to hold more sessions at once than a student ever could.
    const owner = await createUser({ email: "owner@example.com", role: "OWNER" });

    const tokens: string[] = [];
    for (let index = 0; index < 40; index += 1) {
      const session = await import("../src/modules/auth/services/auth/index.js").then((module) =>
        module.startSession(owner, { id: `device-${index}`, label: `Device ${index}` }, {
          device: { id: `device-${index}`, label: `Device ${index}` },
          origin: {},
        }),
      );
      tokens.push(session.refreshToken ?? "");
    }

    // Forty sessions, one refresh each, all from the same address. Under the
    // old per-IP limit of thirty, ten of these students were signed out.
    const codes = await Promise.all(
      tokens.map(async (token) => (await refreshWith(token)).status),
    );

    expect(codes.filter((code) => code === 429)).toHaveLength(0);
    expect(codes.every((code) => code === 200)).toBe(true);
    expect(codes).toHaveLength(RATE_LIMITS.refreshPerSession.limit + 10);
  });

  it("limits one session hammering refresh", async () => {
    await createUser({ email: EMAIL });
    let token = await signIn("device-loop");
    const { limit } = RATE_LIMITS.refreshPerSession;

    const codes: number[] = [];
    for (let attempt = 0; attempt <= limit; attempt += 1) {
      const res = await refreshWith(token);
      codes.push(res.status);
      // Follow the rotation, exactly as a real client would. This is what a
      // key on the token hash would miss: every round would be a new bucket.
      token = cookieValue(res, "rt") ?? token;
    }

    expect(codes.filter((code) => code === 429)).toHaveLength(1);
    expect(codes.at(-1)).toBe(429);
    expect(errorOf(await refreshWith(token)).code).toBe("RATE_LIMITED");
  });

  it("does not let one session's limit touch another's", async () => {
    await createUser({ email: EMAIL });
    let busy = await signIn("device-busy");
    const quiet = await signIn("device-quiet");

    for (let attempt = 0; attempt < RATE_LIMITS.refreshPerSession.limit; attempt += 1) {
      const res = await refreshWith(busy);
      busy = cookieValue(res, "rt") ?? busy;
    }
    expect((await refreshWith(busy)).status).toBe(429);

    // The other tab in the same house carries on.
    expect((await refreshWith(quiet)).status).toBe(200);
  });

  it("counts both sides of a rotation against the same session", async () => {
    await createUser({ email: EMAIL });
    const first = await signIn("device-grace");

    const rotated = await refreshWith(first);
    expect(rotated.status).toBe(200);
    const second = cookieValue(rotated, "rt") ?? "";

    // The retired token is still this session during the grace window, so it
    // must not get a bucket of its own.
    const retry = await refreshWith(first);
    expect(retry.status).toBe(200);

    // Both limiters report in the one RateLimit header, so pick the policy
    // belonging to the per-session one by its quota.
    const header = (await refreshWith(second)).headers["ratelimit"] ?? "";
    const { limit, windowMs } = RATE_LIMITS.refreshPerSession;
    const policy = header
      .split(",")
      .find((part) => part.includes(`"${limit}-in-${windowMs / 60000}min"`));
    const remaining = Number(/r=(\d+)/.exec(policy ?? "")?.[1] ?? "-1");

    // Three refreshes have been counted against the one session.
    expect(remaining).toBe(limit - 3);
  });

  it("leaves a refresh with no session to the flood guard", async () => {
    // A signed-out visitor's client calls refresh once on load. Thousands of
    // them behind one carrier must not share a thirty-wide bucket.
    const codes: number[] = [];
    for (let attempt = 0; attempt < RATE_LIMITS.refreshPerSession.limit + 5; attempt += 1) {
      codes.push((await request(app).post("/api/auth/refresh")).status);
    }

    expect(codes.every((code) => code === 401)).toBe(true);
  });
});

describe("signing in", () => {
  it("still caps guesses at one account from one address", async () => {
    await createUser({ email: EMAIL });
    const { limit } = RATE_LIMITS.loginPerIpEmail;

    for (let attempt = 0; attempt < limit; attempt += 1) {
      expect((await request(app).post("/api/auth/login").send({ email: EMAIL, password: "no" })).status).toBe(401);
    }

    const blocked = await request(app)
      .post("/api/auth/login")
      .send({ email: EMAIL, password: VALID_PASSWORD });
    expect(blocked.status).toBe(429);
  });

  it("does not let one account's guesses lock out the neighbours", async () => {
    await createUser({ email: EMAIL });
    await createUser({ email: "neighbour@example.com" });

    for (let attempt = 0; attempt < RATE_LIMITS.loginPerIpEmail.limit; attempt += 1) {
      await request(app).post("/api/auth/login").send({ email: EMAIL, password: "no" });
    }

    // Same address, different account: unaffected.
    const res = await request(app)
      .post("/api/auth/login")
      .set("Cookie", cookieHeader({ did: "device-neighbour" }))
      .send({ email: "neighbour@example.com", password: VALID_PASSWORD });
    expect(res.status).toBe(200);
  });

  it("still stops one address spraying one guess across many accounts", async () => {
    const { limit } = RATE_LIMITS.loginPerIp;

    const codes: number[] = [];
    for (let attempt = 0; attempt <= limit; attempt += 1) {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: `victim-${attempt}@example.com`, password: "one guess" });
      codes.push(res.status);
    }

    expect(codes.filter((code) => code === 429)).toHaveLength(1);
    expect(codes.at(-1)).toBe(429);
  });
});

describe("resolving a device limit", () => {
  /** Two devices signed in, and a third refused, for one account. */
  async function refused(email: string) {
    const user = await createUser({ email });
    await signIn("device-one", email);
    await signIn("device-two", email);

    const third = await request(app)
      .post("/api/auth/login")
      .set("Cookie", cookieHeader({ did: "device-three" }))
      .send({ email, password: VALID_PASSWORD });

    expect(third.status).toBe(409);
    return { user, challenge: cookieValue(third, "dc") ?? "" };
  }

  it("counts per account, not per address", async () => {
    const first = await refused("one@example.com");
    const second = await refused("two@example.com");

    // Spend one account's allowance entirely.
    for (let attempt = 0; attempt < RATE_LIMITS.deviceResolvePerUser.limit; attempt += 1) {
      await request(app)
        .post("/api/auth/devices/resolve")
        .set("Cookie", cookieHeader({ did: "device-three", dc: first.challenge }))
        .send({ sessionId: "not-a-session" });
    }

    const blocked = await request(app)
      .post("/api/auth/devices/resolve")
      .set("Cookie", cookieHeader({ did: "device-three", dc: first.challenge }))
      .send({ sessionId: "not-a-session" });
    expect(blocked.status).toBe(429);

    // The other account, from the same address, is untouched.
    const other = await request(app)
      .post("/api/auth/devices/resolve")
      .set("Cookie", cookieHeader({ did: "device-three", dc: second.challenge }))
      .send({ sessionId: "not-a-session" });
    expect(other.status).toBe(404);
  });

  it("leaves a request with no usable challenge to the flood guard", async () => {
    const codes: number[] = [];
    for (let attempt = 0; attempt < RATE_LIMITS.deviceResolvePerUser.limit + 5; attempt += 1) {
      const res = await request(app)
        .post("/api/auth/devices/resolve")
        .send({ sessionId: "nothing" });
      codes.push(res.status);
    }

    expect(codes.every((code) => code === 401)).toBe(true);
  });
});

describe("what counts as the client's address", () => {
  it("ignores a forged X-Forwarded-For when no proxy is trusted", async () => {
    // TRUST_PROXY is false here, as in development. If Express believed the
    // header, every attempt below would land in a different bucket and the
    // per-IP limit would be decoration.
    expect(env.TRUST_PROXY).toBe(false);
    const { limit } = RATE_LIMITS.loginPerIp;

    const codes: number[] = [];
    for (let attempt = 0; attempt <= limit; attempt += 1) {
      const res = await request(app)
        .post("/api/auth/login")
        .set("X-Forwarded-For", `203.0.113.${attempt % 255}`)
        .send({ email: `spray-${attempt}@example.com`, password: "one guess" });
      codes.push(res.status);
    }

    expect(codes.at(-1)).toBe(429);
  });
});

describe("the proxy-trust warning", () => {
  /** Runs the check as production would, without changing this process. */
  async function warningsFor(trustProxy: boolean | number | string): Promise<string[]> {
    const warnings: string[] = [];
    const config = await import("../src/config/env.js");
    const original = { NODE_ENV: config.env.NODE_ENV, TRUST_PROXY: config.env.TRUST_PROXY };

    Object.assign(config.env, { NODE_ENV: "production", TRUST_PROXY: trustProxy });
    try {
      const { warnAboutProxyTrust } = await import("../src/config/proxy.js");
      warnAboutProxyTrust({ warn: (message: string) => warnings.push(message) });
    } finally {
      Object.assign(config.env, original);
    }
    return warnings;
  }

  it("says so when nothing is trusted in production", async () => {
    const [warning] = await warningsFor(false);
    expect(warning).toContain("every client shares one rate-limit bucket");
  });

  it("says so when everything is trusted", async () => {
    const [warning] = await warningsFor(true);
    expect(warning).toContain("walk around every rate limit");
  });

  it("is quiet when a hop count is set", async () => {
    expect(await warningsFor(1)).toEqual([]);
  });

  it("is quiet outside production", async () => {
    const warnings: string[] = [];
    const { warnAboutProxyTrust } = await import("../src/config/proxy.js");
    warnAboutProxyTrust({ warn: (message: string) => warnings.push(message) });
    expect(warnings).toEqual([]);
  });
});
