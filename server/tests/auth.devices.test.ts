import { Role } from "@prisma/client";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { setGoogleVerifier } from "../src/lib/auth/google.js";
import {
  DEVICE_LIMIT,
  DEVICE_REMOVAL_WINDOW_MS,
  type DeviceSummary,
} from "../src/lib/auth/devices.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import * as devicesService from "../src/modules/auth/services/devices.service.js";
import * as authService from "../src/modules/auth/services/auth/index.js";
import {
  activeSessionCount,
  cookieAttributes,
  cookieHeader,
  cookieValue,
  createSession,
  createUser,
  deviceChallenge,
  errorOf,
  fakeGoogleVerifier,
  resetDatabase,
  userOf,
  VALID_PASSWORD,
} from "./setup/helpers.js";

const LAPTOP = "device-laptop";
const PHONE = "device-phone";
const TABLET = "device-tablet";

const AGENTS: Record<string, string> = {
  [LAPTOP]: "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36",
  [PHONE]: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Version/17.0 Safari/604.1",
  [TABLET]: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Firefox/121.0",
};

/** A login from one named device. */
function loginFrom(email: string, deviceId: string, cookies: Record<string, string> = {}) {
  return request(app)
    .post("/api/auth/login")
    .set("User-Agent", AGENTS[deviceId] ?? "test")
    .set("Cookie", cookieHeader({ did: deviceId, ...cookies }))
    .send({ email, password: VALID_PASSWORD });
}

function devicesOf(res: request.Response): DeviceSummary[] {
  return (errorOf(res) as unknown as { devices?: DeviceSummary[] }).devices ?? [];
}

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

afterEach(() => {
  setGoogleVerifier(null);
});

describe("the two-device limit", () => {
  it("refuses a third device, and says which two are in the way", async () => {
    const user = await createUser({ email: "two@example.com" });

    expect((await loginFrom(user.email, LAPTOP)).status).toBe(200);
    expect((await loginFrom(user.email, PHONE)).status).toBe(200);

    const third = await loginFrom(user.email, TABLET);

    expect(third.status).toBe(409);
    expect(errorOf(third).code).toBe("DEVICE_LIMIT");

    const devices = devicesOf(third);
    expect(devices).toHaveLength(DEVICE_LIMIT);
    expect(devices.map((device) => device.label).sort()).toEqual([
      "Chrome on Windows",
      "Safari on iPhone",
    ]);
    // The ids are session ids, because that is what resolve acts on.
    const sessions = await prisma.session.findMany({ where: { userId: user.id } });
    expect(devices.map((device) => device.id).sort()).toEqual(
      sessions.map((session) => session.id).sort(),
    );
    for (const device of devices) expect(device.lastSeenAt).toBeTruthy();

    // Refused means refused: no session, and no credentials handed out.
    expect(await activeSessionCount(user.id)).toBe(2);
    expect(cookieValue(third, "at")).toBeUndefined();
    expect(cookieValue(third, "rt")).toBeUndefined();
  });

  it("sends a challenge cookie with the refusal, and never the token itself", async () => {
    const user = await createUser({ email: "challenge@example.com" });
    await loginFrom(user.email, LAPTOP);
    await loginFrom(user.email, PHONE);

    const third = await loginFrom(user.email, TABLET);
    const challenge = cookieValue(third, "dc");

    expect(challenge).toBeTruthy();
    expect(JSON.stringify(third.body)).not.toContain(challenge);

    const attributes = cookieAttributes(third, "dc");
    expect(attributes).toContain("httponly");
    expect(attributes).toContain("samesite=lax");
    expect(attributes).toContain("path=/api/auth/devices");
    // Five minutes, give or take the round trip.
    const maxAge = attributes.find((part) => part.startsWith("max-age="));
    expect(Number(maxAge?.split("=")[1])).toBeGreaterThan(290);
    expect(Number(maxAge?.split("=")[1])).toBeLessThanOrEqual(300);
  });

  it("gives a brand-new browser a device id even when it is turned away", async () => {
    const user = await createUser({ email: "fresh@example.com" });
    await loginFrom(user.email, LAPTOP);
    await loginFrom(user.email, PHONE);

    // No did cookie at all: the challenge is bound to a device, so the
    // browser has to be told which one it is.
    const third = await request(app)
      .post("/api/auth/login")
      .set("User-Agent", AGENTS[TABLET] ?? "test")
      .send({ email: user.email, password: VALID_PASSWORD });

    expect(third.status).toBe(409);
    expect(cookieValue(third, "did")).toBeTruthy();
  });

  it("does not count the same device twice, however often it signs in", async () => {
    const user = await createUser({ email: "same@example.com" });

    for (let attempt = 0; attempt < 4; attempt += 1) {
      expect((await loginFrom(user.email, LAPTOP)).status).toBe(200);
    }

    expect(await activeSessionCount(user.id)).toBe(1);

    const revoked = await prisma.session.findMany({
      where: { userId: user.id, revokedAt: { not: null } },
    });
    expect(revoked).toHaveLength(3);
    for (const session of revoked) expect(session.revokeReason).toBe("replaced");

    // And the second real device still fits.
    expect((await loginFrom(user.email, PHONE)).status).toBe(200);
    expect(await activeSessionCount(user.id)).toBe(2);
  });

  it("exempts the owner", async () => {
    const owner = await createUser({ email: "owner@example.com", role: Role.OWNER });

    // Through the service, not the endpoint: /auth/login refuses the owner
    // outright, and the admin login that will use this does not exist yet.
    // The exemption lives in the session layer, so that is where it is tested.
    for (const device of [LAPTOP, PHONE, TABLET, "device-fourth"]) {
      await authService.startSession(owner, { id: device, label: `Device ${device}` }, {
        device: { id: device, label: `Device ${device}` },
        origin: {},
      });
    }

    expect(await activeSessionCount(owner.id)).toBe(4);
    expect(await prisma.deviceAttempt.count({ where: { userId: owner.id } })).toBe(0);
  });

  it("still limits a student at the same layer", async () => {
    const student = await createUser({ email: "student@example.com" });
    const sessionFor = (device: string) =>
      authService.startSession(student, { id: device, label: `Device ${device}` }, {
        device: { id: device, label: `Device ${device}` },
        origin: {},
      });

    await sessionFor(LAPTOP);
    await sessionFor(PHONE);

    await expect(sessionFor(TABLET)).rejects.toMatchObject({ code: "DEVICE_LIMIT" });
    expect(await activeSessionCount(student.id)).toBe(DEVICE_LIMIT);
  });

  it("applies to Google sign-in too", async () => {
    const user = await createUser({ email: "google@example.com", googleSub: "g-1" });
    await createSession(user.id, LAPTOP);
    await createSession(user.id, PHONE);

    setGoogleVerifier(fakeGoogleVerifier({ sub: "g-1", email: user.email }));
    const res = await request(app)
      .post("/api/auth/google")
      .set("Cookie", cookieHeader({ did: TABLET }))
      .send({ credential: "token" });

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("DEVICE_LIMIT");
    expect(cookieValue(res, "dc")).toBeTruthy();
    expect(await activeSessionCount(user.id)).toBe(2);
  });

  it("applies to registering as well, so a third device cannot sidestep it", async () => {
    const user = await createUser({ email: "reg@example.com" });
    await createSession(user.id, LAPTOP);
    await createSession(user.id, PHONE);

    // Same address: register answers 409 EMAIL_TAKEN long before the limit.
    const taken = await request(app)
      .post("/api/auth/register")
      .set("Cookie", cookieHeader({ did: TABLET }))
      .send({ email: user.email, password: VALID_PASSWORD });
    expect(errorOf(taken).code).toBe("EMAIL_TAKEN");

    // A new account on a device that is busy for someone else is still fine:
    // the limit is per account, not per device.
    const fresh = await request(app)
      .post("/api/auth/register")
      .set("Cookie", cookieHeader({ did: TABLET }))
      .send({ email: "new@example.com", password: VALID_PASSWORD });
    expect(fresh.status).toBe(201);
  });

  it("makes a sign-in wait while another one is still counting", async () => {
    const user = await createUser({ email: "lock@example.com" });
    await createSession(user.id, LAPTOP);

    let release = (): void => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });

    // Stands in for a sign-in that has taken the lock and not yet committed.
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
        await held;
      },
      { timeout: 20_000, maxWait: 20_000 },
    );
    await new Promise((resolve) => setTimeout(resolve, 200));

    let finished = false;
    const signIn = authService
      .startSession(user, { id: PHONE, label: "Phone" }, {
        device: { id: PHONE, label: "Phone" },
        origin: {},
      })
      .then((result) => {
        finished = true;
        return result;
      });

    await new Promise((resolve) => setTimeout(resolve, 700));

    // The whole point: it is blocked on the row, not reading around it. Take
    // the SELECT ... FOR UPDATE out of startSession and this is already true.
    expect(finished).toBe(false);

    release();
    await holder;
    await signIn;

    expect(finished).toBe(true);
    expect(await activeSessionCount(user.id)).toBe(DEVICE_LIMIT);
  });

  it("never lets two simultaneous sign-ins both take the last slot", async () => {
    const user = await createUser({ email: "race@example.com" });
    await createSession(user.id, LAPTOP);

    // The outcome, where the test above is the proof: whether these really
    // overlap depends on how warm the connection pool is, so this one can
    // pass for the wrong reason. It is here because the number of sessions
    // left behind is what actually matters.
    const contenders = Array.from({ length: 8 }, (_, index) => `device-${index}`);

    const results = await Promise.allSettled(
      contenders.map((id) =>
        authService.startSession(user, { id, label: `Device ${id}` }, {
          device: { id, label: `Device ${id}` },
          origin: {},
        }),
      ),
    );

    // One free slot, eight devices going for it.
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(7);
    expect(await activeSessionCount(user.id)).toBe(DEVICE_LIMIT);
  });
});

describe("resolving the limit", () => {
  /** Two devices signed in, and a third one refused with a challenge. */
  async function refused(email = "resolve@example.com") {
    const user = await createUser({ email });
    const first = await loginFrom(user.email, LAPTOP);
    await loginFrom(user.email, PHONE);
    const third = await loginFrom(user.email, TABLET);

    return {
      user,
      challenge: cookieValue(third, "dc") ?? "",
      devices: devicesOf(third),
      laptopRefresh: cookieValue(first, "rt") ?? "",
    };
  }

  function resolveWith(body: object, cookies: Record<string, string | undefined>) {
    return request(app)
      .post("/api/auth/devices/resolve")
      .set("Cookie", cookieHeader(cookies))
      .send(body);
  }

  it("signs this device in and signs the chosen one out", async () => {
    const { user, challenge, devices, laptopRefresh } = await refused();
    const chosen = devices.find((device) => device.label === "Chrome on Windows");

    const res = await resolveWith(
      { sessionId: chosen?.id },
      { did: TABLET, dc: challenge },
    );

    expect(res.status).toBe(200);
    expect(userOf(res).email).toBe(user.email);
    expect(cookieValue(res, "at")).toBeTruthy();
    expect(cookieValue(res, "rt")).toBeTruthy();
    // Spent, so it cannot buy a second swap.
    expect(cookieValue(res, "dc")).toBeUndefined();

    expect(await activeSessionCount(user.id)).toBe(DEVICE_LIMIT);

    const removed = await prisma.session.findUnique({ where: { id: chosen?.id ?? "" } });
    expect(removed?.revokeReason).toBe("device_removed");

    // The laptop finds out on its next request.
    const stale = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookieHeader({ rt: laptopRefresh }));
    expect(stale.status).toBe(401);

    // And the cooldown has started.
    const after = await prisma.user.findUnique({ where: { id: user.id } });
    expect(after?.lastDeviceRemovalAt).toBeTruthy();
  });

  it("refuses a challenge that has expired", async () => {
    const { user, devices } = await refused("expired@example.com");
    const stale = await deviceChallenge({ sub: user.id, did: TABLET, expiresInMs: -1000 });

    const res = await resolveWith({ sessionId: devices[0]?.id }, { did: TABLET, dc: stale });

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("CHALLENGE_EXPIRED");
    expect(await activeSessionCount(user.id)).toBe(2);
  });

  it("refuses a challenge signed with the wrong key", async () => {
    const { user, devices } = await refused("forged@example.com");
    const forged = await deviceChallenge({ sub: user.id, did: TABLET, secret: "not-the-secret" });

    const res = await resolveWith({ sessionId: devices[0]?.id }, { did: TABLET, dc: forged });

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("CHALLENGE_EXPIRED");
  });

  it("refuses a challenge issued to another device", async () => {
    const { user, challenge, devices } = await refused("other@example.com");

    // The cookie is real; the browser presenting it is not the one it names.
    const res = await resolveWith(
      { sessionId: devices[0]?.id },
      { did: "device-somebody-else", dc: challenge },
    );

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("CHALLENGE_EXPIRED");
    expect(await activeSessionCount(user.id)).toBe(2);
  });

  it("refuses an access token used in place of a challenge", async () => {
    const { user, devices } = await refused("purpose@example.com");
    const wrongPurpose = await deviceChallenge({ sub: user.id, did: TABLET, purpose: "access" });

    const res = await resolveWith(
      { sessionId: devices[0]?.id },
      { did: TABLET, dc: wrongPurpose },
    );

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("CHALLENGE_EXPIRED");
  });

  it("refuses with no challenge at all", async () => {
    const { devices } = await refused("none@example.com");
    const res = await resolveWith({ sessionId: devices[0]?.id }, { did: TABLET });

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("CHALLENGE_EXPIRED");
  });

  it("will not sign out a session that is not the user's own", async () => {
    const { user, challenge } = await refused("stranger@example.com");
    const other = await createUser({ email: "elsewhere@example.com" });
    const theirs = await createSession(other.id, "device-theirs");

    const res = await resolveWith({ sessionId: theirs.id }, { did: TABLET, dc: challenge });

    expect(res.status).toBe(404);
    expect(await activeSessionCount(other.id)).toBe(1);
    expect(await activeSessionCount(user.id)).toBe(2);
  });

  /**
   * Two swaps in a week are fine, and used not to be.
   *
   * A cleared cookie is a new device, and so is a private window, a new
   * browser profile, and a phone that wiped its site data. None of those is
   * a second person, and under the old one-a-week rule any of them could
   * lock a paying student out of the course for seven days.
   */
  it("lets a second swap through in the same week", async () => {
    const { user, challenge, devices } = await refused("twice@example.com");
    await spendRemovals(user.id, 1);

    const res = await resolveWith({ sessionId: devices[0]?.id }, { did: TABLET, dc: challenge });

    expect(res.status).toBe(200);
    expect(await activeSessionCount(user.id)).toBe(DEVICE_LIMIT);
  });

  it("refuses the fourth swap in a week, and says when it lifts", async () => {
    const { user, challenge, devices } = await refused("cooldown@example.com");
    // Three already spent, the oldest two days ago: the wait ends seven days
    // after that one, which is when there is room for a fourth.
    const oldest = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    await prisma.deviceRemoval.create({
      data: { userId: user.id, sessionId: "spent-oldest", via: "device_list", createdAt: oldest },
    });
    await spendRemovals(user.id, 2);

    const res = await resolveWith({ sessionId: devices[0]?.id }, { did: TABLET, dc: challenge });

    expect(res.status).toBe(429);
    expect(errorOf(res).code).toBe("DEVICE_COOLDOWN");

    const retryAt = (errorOf(res) as unknown as { retryAt: string }).retryAt;
    expect(new Date(retryAt).getTime()).toBe(oldest.getTime() + DEVICE_REMOVAL_WINDOW_MS);

    expect(await activeSessionCount(user.id)).toBe(2);
  });

  /** The window rolls: the oldest leaving it hands the allowance back. */
  it("lets a swap through once the oldest of the three falls out of the window", async () => {
    const { user, challenge, devices } = await refused("lapsed@example.com");
    await spendRemovals(user.id, 1, DEVICE_REMOVAL_WINDOW_MS + 1000);
    await spendRemovals(user.id, 2);

    const res = await resolveWith({ sessionId: devices[0]?.id }, { did: TABLET, dc: challenge });

    expect(res.status).toBe(200);
    expect(await activeSessionCount(user.id)).toBe(DEVICE_LIMIT);
  });

  it("needs a session id", async () => {
    const { challenge } = await refused("empty@example.com");
    const res = await resolveWith({}, { did: TABLET, dc: challenge });
    expect(res.status).toBe(422);
  });

  it("stops after ten tries", async () => {
    const { challenge, devices } = await refused("grind@example.com");

    const codes: number[] = [];
    for (let attempt = 0; attempt < 11; attempt += 1) {
      const res = await resolveWith(
        { sessionId: devices[0]?.id },
        { did: "device-wrong", dc: challenge },
      );
      codes.push(res.status);
    }

    expect(codes.filter((code) => code === 429)).toHaveLength(1);
    expect(codes.at(-1)).toBe(429);
  });
});

describe("the device list", () => {
  /** Signs in on two devices and returns the access cookie of the first. */
  async function signedIn(email = "list@example.com") {
    const user = await createUser({ email });
    const laptop = await loginFrom(user.email, LAPTOP);
    const phone = await loginFrom(user.email, PHONE);
    return {
      user,
      laptopAccess: cookieValue(laptop, "at") ?? "",
      phoneAccess: cookieValue(phone, "at") ?? "",
    };
  }

  it("shows the signed-in devices and marks the current one", async () => {
    const { user, laptopAccess } = await signedIn();

    const res = await request(app)
      .get("/api/auth/devices")
      .set("Cookie", cookieHeader({ at: laptopAccess, did: LAPTOP }));

    expect(res.status).toBe(200);
    const devices = res.body as {
      id: string;
      label: string;
      current: boolean;
      lastSeenAt: string;
      createdAt: string;
    }[];

    expect(devices).toHaveLength(2);
    expect(devices.filter((device) => device.current)).toHaveLength(1);
    expect(devices.find((device) => device.current)?.label).toBe("Chrome on Windows");
    for (const device of devices) {
      expect(device.lastSeenAt).toBeTruthy();
      expect(device.createdAt).toBeTruthy();
    }
    expect(user.id).toBeTruthy();
  });

  it("needs a session", async () => {
    const res = await request(app).get("/api/auth/devices");
    expect(res.status).toBe(401);
  });

  it("signs another device out", async () => {
    const { user, laptopAccess, phoneAccess } = await signedIn("remove@example.com");
    const phone = await prisma.session.findFirst({ where: { userId: user.id, deviceId: PHONE } });

    const res = await request(app)
      .delete(`/api/auth/devices/${phone?.id ?? ""}`)
      .set("Cookie", cookieHeader({ at: laptopAccess, did: LAPTOP }));

    expect(res.status).toBe(204);
    expect(await activeSessionCount(user.id)).toBe(1);

    const after = await prisma.session.findUnique({ where: { id: phone?.id ?? "" } });
    expect(after?.revokeReason).toBe("device_removed");

    // The phone is out on its next request.
    const stale = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieHeader({ at: phoneAccess, did: PHONE }));
    expect(stale.status).toBe(401);
  });

  it("will not sign out the device asking", async () => {
    const { user, laptopAccess } = await signedIn("self@example.com");
    const laptop = await prisma.session.findFirst({
      where: { userId: user.id, deviceId: LAPTOP },
    });

    const res = await request(app)
      .delete(`/api/auth/devices/${laptop?.id ?? ""}`)
      .set("Cookie", cookieHeader({ at: laptopAccess, did: LAPTOP }));

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("USE_LOGOUT");
    expect(await activeSessionCount(user.id)).toBe(2);
    // And it did not quietly spend the week's device change.
    const after = await prisma.user.findUnique({ where: { id: user.id } });
    expect(after?.lastDeviceRemovalAt).toBeNull();
  });

  it("will not sign out somebody else's device", async () => {
    const { laptopAccess } = await signedIn("mine@example.com");
    const other = await createUser({ email: "yours@example.com" });
    const theirs = await createSession(other.id, "device-theirs");

    const res = await request(app)
      .delete(`/api/auth/devices/${theirs.id}`)
      .set("Cookie", cookieHeader({ at: laptopAccess, did: LAPTOP }));

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe("DEVICE_NOT_FOUND");
    expect(await activeSessionCount(other.id)).toBe(1);
  });

  /**
   * One removal every seven days means one, not one per request that
   * happens to arrive in the same moment.
   *
   * The cooldown was read before the transaction opened, so two requests
   * both read the same `lastDeviceRemovalAt`, both found it clear, and both
   * went on to revoke a different device — a student with three devices
   * signed in could empty two of them in one press of two buttons, and the
   * week's wait only began after the second. The check now happens inside
   * the transaction, behind a lock on the student's own row, so the second
   * request waits for the first and then sees what it did.
   */
  it("never lets two removals at the same moment both spend the last one", async () => {
    const user = await createUser({ email: "devrace@example.com" });
    const laptop = await createSession(user.id, LAPTOP);
    const phone = await createSession(user.id, PHONE);
    const tablet = await createSession(user.id, TABLET);

    // Two of the three already spent, so there is exactly one left to race
    // for. With a full allowance both requests should succeed, and do.
    await spendRemovals(user.id, 2);

    const context = { device: { id: LAPTOP, label: "Laptop" }, origin: {} };

    const results = await Promise.allSettled([
      devicesService.removeDevice(user.id, phone.id, laptop.id, context),
      devicesService.removeDevice(user.id, tablet.id, laptop.id, context),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);

    // The laptop, and exactly one of the two it was asked to sign out.
    expect(await activeSessionCount(user.id)).toBe(2);

    // And the one that was refused was told why, rather than failing oddly.
    const refusal = results.find((result) => result.status === "rejected");
    expect((refusal as PromiseRejectedResult).reason).toMatchObject({
      code: "DEVICE_COOLDOWN",
    });

    // One allowance spent, not two: three rows, not four.
    expect(await prisma.deviceRemoval.count({ where: { userId: user.id } })).toBe(3);
  });

  /**
   * And with room left, two at once are both allowed.
   *
   * The counterpart to the test above: the lock is there to stop one
   * allowance paying for two removals, not to serialise the whole feature.
   */
  it("lets two removals at the same moment both through when there is room", async () => {
    const user = await createUser({ email: "devroom@example.com" });
    const laptop = await createSession(user.id, LAPTOP);
    const phone = await createSession(user.id, PHONE);
    const tablet = await createSession(user.id, TABLET);

    const context = { device: { id: LAPTOP, label: "Laptop" }, origin: {} };

    const results = await Promise.allSettled([
      devicesService.removeDevice(user.id, phone.id, laptop.id, context),
      devicesService.removeDevice(user.id, tablet.id, laptop.id, context),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(2);
    expect(await activeSessionCount(user.id)).toBe(1);
    expect(await prisma.deviceRemoval.count({ where: { userId: user.id } })).toBe(2);
  });

  it("applies the same allowance as the sign-in path", async () => {
    const { user, laptopAccess } = await signedIn("listcool@example.com");
    await spendRemovals(user.id, 3);
    const phone = await prisma.session.findFirst({ where: { userId: user.id, deviceId: PHONE } });

    const res = await request(app)
      .delete(`/api/auth/devices/${phone?.id ?? ""}`)
      .set("Cookie", cookieHeader({ at: laptopAccess, did: LAPTOP }));

    expect(res.status).toBe(429);
    expect(errorOf(res).code).toBe("DEVICE_COOLDOWN");
    expect((errorOf(res) as unknown as { retryAt: string }).retryAt).toBeTruthy();
    expect(await activeSessionCount(user.id)).toBe(2);
  });

  it("gives the allowance back when the owner resets the account", async () => {
    const { user } = await signedIn("listreset@example.com");
    await spendRemovals(user.id, 3);

    await devicesService.resetDevices(user.id, user.id);

    expect(await prisma.deviceRemoval.count({ where: { userId: user.id } })).toBe(0);
    const after = await prisma.user.findUnique({ where: { id: user.id } });
    expect(after?.lastDeviceRemovalAt).toBeNull();
  });
});

/**
 * Spends removals without having to perform them.
 *
 * The allowance is counted from rows, so filling it is writing rows. `ago`
 * places them in the past: the window is seven days and the tests need to
 * stand on both sides of its edge.
 */
async function spendRemovals(userId: string, count: number, agoMs = 0): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    await prisma.deviceRemoval.create({
      data: {
        userId,
        sessionId: `spent-${String(i)}`,
        via: "device_list",
        createdAt: new Date(Date.now() - agoMs),
      },
    });
  }
}

describe("what gets recorded", () => {
  it("writes a row and an audit entry for every outcome", async () => {
    const user = await createUser({ email: "recorded@example.com" });
    await loginFrom(user.email, LAPTOP);
    await loginFrom(user.email, PHONE);

    // REFUSED
    const third = await loginFrom(user.email, TABLET);
    const challenge = cookieValue(third, "dc") ?? "";
    const chosen = devicesOf(third)[0];

    // COOLDOWN
    await spendRemovals(user.id, 3);
    await request(app)
      .post("/api/auth/devices/resolve")
      .set("User-Agent", AGENTS[TABLET] ?? "test")
      .set("Cookie", cookieHeader({ did: TABLET, dc: challenge }))
      .send({ sessionId: chosen?.id });

    // RESOLVED
    await prisma.deviceRemoval.deleteMany({ where: { userId: user.id } });
    const resolved = await request(app)
      .post("/api/auth/devices/resolve")
      .set("User-Agent", AGENTS[TABLET] ?? "test")
      .set("Cookie", cookieHeader({ did: TABLET, dc: challenge }))
      .send({ sessionId: chosen?.id });
    expect(resolved.status).toBe(200);

    const attempts = await prisma.deviceAttempt.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
    });
    expect(attempts.map((attempt) => attempt.outcome)).toEqual([
      "REFUSED",
      "COOLDOWN",
      "RESOLVED",
    ]);
    for (const attempt of attempts) {
      expect(attempt.deviceId).toBe(TABLET);
      expect(attempt.deviceLabel).toBe("Firefox on macOS");
      expect(attempt.userAgent).toBe(AGENTS[TABLET]);
      expect(attempt.ip).toBeTruthy();
    }

    const actions = (
      await prisma.auditLog.findMany({ where: { actorId: user.id }, orderBy: { createdAt: "asc" } })
    ).map((entry) => entry.action);
    expect(actions).toContain("auth.device_limit");
    expect(actions).toContain("auth.device_cooldown");
    expect(actions).toContain("auth.device_removed");
  });

  it("records the refusal even though its transaction rolled back", async () => {
    const user = await createUser({ email: "rollback@example.com" });
    await createSession(user.id, LAPTOP);
    await createSession(user.id, PHONE);

    await loginFrom(user.email, TABLET);

    // The session the refused sign-in would have created is gone; the row
    // saying it was refused is not.
    expect(await activeSessionCount(user.id)).toBe(2);
    expect(await prisma.deviceAttempt.count({ where: { userId: user.id } })).toBe(1);
  });
});

describe("resetting an account for a student", () => {
  /*
   * The device-sharing figures the owner reads now live with the students
   * module, which asks the same question with one threshold and one window.
   * The tests that covered them moved to `admin.students.test.ts`; what is
   * left here is resetting an account, which is this module's own.
   */

  it("clears every device and the cooldown when support resets an account", async () => {
    const user = await createUser({ email: "reset@example.com" });
    const owner = await createUser({ email: "support@example.com", role: Role.OWNER });
    await createSession(user.id, LAPTOP);
    await createSession(user.id, PHONE);
    await prisma.user.update({
      where: { id: user.id },
      data: { lastDeviceRemovalAt: new Date() },
    });

    const revoked = await devicesService.resetDevices(user.id, owner.id);

    expect(revoked).toBe(2);
    expect(await activeSessionCount(user.id)).toBe(0);
    const after = await prisma.user.findUnique({ where: { id: user.id } });
    expect(after?.lastDeviceRemovalAt).toBeNull();

    const audit = await prisma.auditLog.findFirst({ where: { action: "auth.devices_reset" } });
    expect(audit?.actorId).toBe(owner.id);
    expect(audit?.targetId).toBe(user.id);

    // And they can sign in again straight away.
    expect((await loginFrom(user.email, TABLET)).status).toBe(200);
  });
});
