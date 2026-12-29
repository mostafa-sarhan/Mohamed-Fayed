import { Role, SessionKind } from "@prisma/client";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { signAccessToken, signAdminAccessToken } from "../src/lib/auth/tokens.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  adminCookies,
  createSession,
  createUser,
  errorOf,
  resetDatabase,
  setUpOwner,
  signInAdmin,
  VALID_PASSWORD,
} from "./setup/helpers.js";

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

/** Every guarded route, so the guard is proved on all of them and not one. */
const GUARDED: [string, string][] = [
  ["get", "/api/admin/account"],
  ["get", "/api/admin/account/sessions"],
  ["post", "/api/admin/account/password"],
  ["post", "/api/admin/account/recovery-codes"],
  ["post", "/api/admin/account/totp/start"],
  ["post", "/api/admin/account/totp/confirm"],
  ["post", "/api/admin/account/sessions/revoke-others"],
  ["delete", "/api/admin/account/sessions/some-id"],
  ["get", "/api/admin/overview"],
  ["get", "/api/admin/payments"],
];

function call(method: string, path: string, cookie?: string) {
  const test = method === "get"
    ? request(app).get(path)
    : method === "delete"
      ? request(app).delete(path)
      : request(app).post(path);
  return cookie === undefined ? test : test.set("Cookie", cookie);
}

/** A signed-in student, as a Cookie header. */
async function studentCookie(): Promise<string> {
  const user = await createUser({ emailVerified: true });
  const res = await request(app)
    .post("/api/auth/login")
    .send({ email: user.email, password: VALID_PASSWORD });

  const header = res.headers["set-cookie"] as unknown as string[] | undefined;
  const at = header?.map((line) => /(^|;\s*)at=([^;]+)/.exec(line)?.[2]).find(Boolean);
  return `at=${at ?? ""}`;
}

describe("the guard on /api/admin", () => {
  it("answers 401 to a caller with no session at all", async () => {
    for (const [method, path] of GUARDED) {
      const res = await call(method, path);
      expect(res.status, `${method} ${path}`).toBe(401);
      expect(errorOf(res).code).toBe("UNAUTHENTICATED");
    }
  });

  it("answers 404 to a signed-in student, so the dashboard is not revealed", async () => {
    const cookie = await studentCookie();

    for (const [method, path] of GUARDED) {
      const res = await call(method, path, cookie);
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(errorOf(res).code).toBe("NOT_FOUND");
    }
  });

  it("gives a student exactly what an unknown URL gives", async () => {
    const cookie = await studentCookie();

    // A route that exists and is guarded, and one that was never there.
    const guarded = await request(app).get("/api/admin/account").set("Cookie", cookie);
    const nowhere = await request(app).get("/api/admin/nothing-here").set("Cookie", cookie);

    expect(guarded.status).toBe(nowhere.status);
    expect(errorOf(guarded).code).toBe(errorOf(nowhere).code);
    // The answers differ only by the path the student themselves sent, which
    // tells them nothing they did not already know.
    expect(errorOf(guarded).message).toBe("No route for GET /api/admin/account");
    expect(errorOf(nowhere).message).toBe("No route for GET /api/admin/nothing-here");
  });

  it("lets the owner through", async () => {
    const owner = await setUpOwner();
    const cookies = await adminCookies(owner);

    const res = await request(app).get("/api/admin/account").set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: owner.user.email });
  });

  it("refuses an admin session that has been revoked", async () => {
    const owner = await setUpOwner();
    const cookies = await adminCookies(owner);

    await prisma.session.updateMany({
      where: { userId: owner.user.id, kind: SessionKind.ADMIN },
      data: { revokedAt: new Date(), revokeReason: "test" },
    });

    const res = await request(app).get("/api/admin/account").set("Cookie", cookies);
    expect(res.status).toBe(401);
  });

  it("refuses an admin session that has expired", async () => {
    const owner = await setUpOwner();
    const cookies = await adminCookies(owner);

    await prisma.session.updateMany({
      where: { userId: owner.user.id, kind: SessionKind.ADMIN },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const res = await request(app).get("/api/admin/account").set("Cookie", cookies);
    expect(res.status).toBe(401);
  });

  it("refuses the moment the account stops being the owner", async () => {
    const owner = await setUpOwner();
    const cookies = await adminCookies(owner);

    await prisma.user.update({ where: { id: owner.user.id }, data: { role: Role.STUDENT } });

    // The token has not expired and the session is live; the role is read from
    // the row, so it stops working on the very next request.
    const res = await request(app).get("/api/admin/account").set("Cookie", cookies);
    expect(res.status).toBe(401);
  });

  it("refuses a student's access token dressed as an admin one", async () => {
    const user = await createUser();
    const session = await createSession(user.id, "device-1");
    const token = await signAccessToken({ sub: user.id, sid: session.id });

    const res = await request(app).get("/api/admin/account").set("Cookie", `aat=${token}`);

    // It does not even verify: the admin token carries a purpose claim a
    // student's token does not have.
    expect(res.status).toBe(401);
  });

  it("refuses an admin token that names a student session", async () => {
    const owner = await setUpOwner();
    const student = await createSession(owner.user.id, "device-1");
    const token = await signAdminAccessToken({ sub: owner.user.id, sid: student.id });

    const res = await request(app).get("/api/admin/account").set("Cookie", `aat=${token}`);

    expect(res.status).toBe(401);
  });

  it("does not guard the setup and sign-in routes", async () => {
    // They answer on their own terms — a bad token, a bad password — rather
    // than 401 from a guard. That is what makes them reachable at all.
    const setup = await request(app).post("/api/admin/setup/check").send({ token: "nope" });
    expect(setup.status).toBe(400);

    const login = await request(app)
      .post("/api/admin/auth/login")
      .send({ email: "nobody@example.com", password: "something or other" });
    expect(login.status).toBe(401);
  });
});

describe("admin sessions and student sessions", () => {
  it("do not share the student device limit", async () => {
    const owner = await setUpOwner();

    await signInAdmin(owner);
    await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });
    await signInAdmin(owner);

    // Two dashboard sessions, and the device limit has not noticed either.
    const admin = await prisma.session.count({
      where: { userId: owner.user.id, kind: SessionKind.ADMIN, revokedAt: null },
    });
    expect(admin).toBe(2);
    const student = await prisma.session.count({
      where: { userId: owner.user.id, kind: SessionKind.STUDENT, revokedAt: null },
    });
    expect(student).toBe(0);
  });

  it("cannot be refreshed through each other's endpoint", async () => {
    const owner = await setUpOwner();
    const { jar } = await signInAdmin(owner);

    // The admin refresh token, offered at the students' refresh endpoint.
    const res = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `rt=${jar.art ?? ""}`);

    expect(res.status).toBe(401);
    // And the admin session is untouched: nothing was rotated or revoked.
    const session = await prisma.session.findFirstOrThrow({
      where: { userId: owner.user.id, kind: SessionKind.ADMIN },
    });
    expect(session.revokedAt).toBeNull();
    expect(session.rotatedAt).toBeNull();
  });
});
