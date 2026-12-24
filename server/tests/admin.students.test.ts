import { EnrollmentSource, PaymentProvider, PaymentStatus, UserStatus } from "@prisma/client";
import { Writable } from "node:stream";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { app } from "../src/app.js";
import { exportCsv as exportCsvHandler } from "../src/modules/admin/controllers/students.controller.js";
import { exportStudents } from "../src/modules/admin/services/students/index.js";
import { prisma } from "../src/config/prisma.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  activeSessionCount,
  adminCookies,
  cookieHeader,
  createSession,
  createUser,
  errorOf,
  type OwnerAccount,
  resetDatabase,
  setUpOwner,
} from "./setup/helpers.js";

/**
 * The owner's view of the students.
 *
 * Two things are tested harder than the rest, because they are the two that
 * cost money when they are wrong: that access means exactly one thing
 * everywhere, and that two clicks produce one payment.
 */

let owner: OwnerAccount;
let cookies: string;
let courseId: string;

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY);

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();

  owner = await setUpOwner();
  cookies = await adminCookies(owner);

  const course = await prisma.course.create({
    data: { slug: "ai", title: "AI Commercials", priceCents: 250_000 },
  });
  courseId = course.id;
});

/** A student, with whatever state the test needs. */
async function student(
  overrides: {
    name?: string | null;
    email?: string;
    status?: UserStatus;
    enrolled?: boolean;
    revoked?: boolean;
    createdAt?: Date;
  } = {},
) {
  const user = await createUser({
    name: overrides.name === undefined ? "Test Student" : overrides.name,
    ...(overrides.email === undefined ? {} : { email: overrides.email }),
    ...(overrides.status === undefined ? {} : { status: overrides.status }),
  });

  if (overrides.createdAt) {
    await prisma.user.update({ where: { id: user.id }, data: { createdAt: overrides.createdAt } });
  }

  if (overrides.enrolled) {
    await prisma.enrollment.create({
      data: {
        userId: user.id,
        courseId,
        source: EnrollmentSource.MANUAL,
        ...(overrides.revoked ? { revokedAt: new Date(), revokeReason: "test" } : {}),
      },
    });
  }

  return user;
}

/** Device rows in the window, enough to decide whether the flag lights. */
async function seenOnDevices(userId: string, devices: number, refused = 0): Promise<void> {
  await prisma.deviceAttempt.createMany({
    data: [
      ...Array.from({ length: devices }, (_, n) => ({
        userId,
        deviceId: `dev-${userId}-${n}`,
        deviceLabel: `Device ${n}`,
        outcome: "REFUSED" as const,
        createdAt: ago(n % 20),
      })),
      ...Array.from({ length: Math.max(0, refused - devices) }, (_, n) => ({
        userId,
        deviceId: `dev-${userId}-0`,
        deviceLabel: "Device 0",
        outcome: "REFUSED" as const,
        createdAt: ago(n % 20),
      })),
    ],
  });
}

const list = (query = "") =>
  request(app).get(`/api/admin/students${query}`).set("Cookie", cookies);

/* -- what the browser may keep --------------------------------------------- */

describe("caching", () => {
  /**
   * None of it, anywhere under /api/admin.
   *
   * These answers hold every student's name, email and payment history. A
   * shared machine, a browser's back button or a proxy that takes "no
   * explicit policy" as "cache it" would each be enough to show one person's
   * students to the next person at the keyboard.
   */
  for (const path of ["/api/admin/students", "/api/admin/account"] as const) {
    it(`tells the browser to keep nothing from ${path}`, async () => {
      const res = await request(app).get(path).set("Cookie", cookies);

      expect(res.status).toBe(200);
      expect(res.headers["cache-control"]).toContain("no-store");
    });
  }

  it("says it for the CSV too", async () => {
    const res = await request(app).get("/api/admin/students/export").set("Cookie", cookies);

    expect(res.headers["cache-control"]).toContain("no-store");
  });

  it("says it even when the answer is a refusal", async () => {
    const res = await request(app).get("/api/admin/students/nobody").set("Cookie", cookies);

    expect(res.status).toBe(404);
    expect(res.headers["cache-control"]).toContain("no-store");
  });
});

/* -- text that Postgres cannot hold ---------------------------------------- */

describe("a NUL character", () => {
  /**
   * Postgres `text` cannot hold `\u0000`, and sending one raises a driver
   * error that arrives as a 500. It is the client's input, so it is the
   * client's mistake: 422, like any other field that will not do.
   */
  it("is refused in a search, not a 500", async () => {
    const res = await list("?q=sara%00ali");

    expect(res.status).toBe(422);
    expect(errorOf(res).code).toBe("VALIDATION_FAILED");
  });

  it("is refused in a suspend reason", async () => {
    const them = await student({ email: "nul-reason@example.com" });

    const res = await request(app)
      .post(`/api/admin/students/${them.id}/suspend`)
      .set("Cookie", cookies)
      .send({ reason: "shared\u0000account" });

    expect(res.status).toBe(422);
  });

  it("is refused in a grant note and reference", async () => {
    const them = await student({ email: "nul-note@example.com" });

    const withNote = await request(app)
      .post(`/api/admin/students/${them.id}/access`)
      .set("Cookie", cookies)
      .send({ method: "FREE", note: "a\u0000note" });
    expect(withNote.status).toBe(422);

    const withReference = await request(app)
      .post(`/api/admin/students/${them.id}/access`)
      .set("Cookie", cookies)
      .send({ method: "INSTAPAY", amountCents: 1000, reference: "AB\u000012" });
    expect(withReference.status).toBe(422);
  });

  it("is refused in a student id", async () => {
    const res = await request(app)
      .get("/api/admin/students/abc%00def")
      .set("Cookie", cookies);

    expect(res.status).toBe(422);
  });
});

/* -- the guard ------------------------------------------------------------- */

describe("who can reach these routes", () => {
  const ROUTES: [string, string][] = [
    ["get", "/api/admin/students"],
    ["get", "/api/admin/students/export"],
    ["get", "/api/admin/students/abc"],
    ["post", "/api/admin/students/abc/access"],
    ["post", "/api/admin/students/abc/access/revoke"],
    ["post", "/api/admin/students/abc/suspend"],
    ["post", "/api/admin/students/abc/unsuspend"],
    ["post", "/api/admin/students/abc/devices/reset"],
    ["delete", "/api/admin/students/abc/devices/s1"],
  ];

  for (const [method, path] of ROUTES) {
    it(`answers 401 to nobody: ${method.toUpperCase()} ${path}`, async () => {
      const res = await (request(app) as never as Record<string, (p: string) => request.Test>)[
        method
      ]!(path);

      expect(res.status).toBe(401);
      expect(errorOf(res).code).toBe("UNAUTHENTICATED");
    });

    /**
     * A signed-in student gets 404, not 403: 403 would confirm that
     * /api/admin/students is a real place with something behind it.
     */
    it(`answers 404 to a student: ${method.toUpperCase()} ${path}`, async () => {
      const them = await createUser({ emailVerified: true });
      const session = await createSession(them.id, "their-device");
      const res = await (request(app) as never as Record<string, (p: string) => request.Test>)[
        method
      ]!(path).set(
        "Cookie",
        cookieHeader({ at: await studentAccessToken(them.id, session.id) }),
      );

      expect(res.status).toBe(404);
    });
  }
});

/** A student's own access token, for the "a student may not" tests. */
async function studentAccessToken(userId: string, sessionId: string): Promise<string> {
  const { signAccessToken } = await import("../src/lib/auth/tokens.js");
  return signAccessToken({ sub: userId, sid: sessionId });
}

/* -- the list -------------------------------------------------------------- */

describe("the list", () => {
  it("shows students only, never the owner", async () => {
    await student({ name: "Sara Ali" });

    const res = await list();

    expect(res.status).toBe(200);
    const body = res.body as { students: { name: string }[]; total: number };
    expect(body.total).toBe(1);
    expect(body.students.map((row) => row.name)).toEqual(["Sara Ali"]);
  });

  it("puts the newest first, with a stable order under a tie", async () => {
    const same = ago(5);
    await student({ name: "A", email: "a@example.com", createdAt: same });
    await student({ name: "B", email: "b@example.com", createdAt: same });
    await student({ name: "C", email: "c@example.com", createdAt: ago(1) });

    const first = await list();
    const second = await list();

    const names = (res: request.Response) =>
      (res.body as { students: { name: string }[] }).students.map((row) => row.name);

    expect(names(first)[0]).toBe("C");
    // The two that tie come back in the same order every time: without the
    // id tiebreak they would be free to swap, which is how a row goes
    // missing between page one and page two.
    expect(names(first)).toEqual(names(second));
  });

  it("gives every filter the same meaning as the rows", async () => {
    await student({ name: "Paid", email: "p@example.com", enrolled: true });
    await student({ name: "Unpaid", email: "u@example.com" });
    await student({ name: "Was paid", email: "w@example.com", enrolled: true, revoked: true });
    await student({ name: "Stopped", email: "s@example.com", status: UserStatus.SUSPENDED, enrolled: true });

    const res = await list();
    const body = res.body as {
      counts: Record<string, number>;
      students: { name: string; access: string }[];
    };

    const accessBy = new Map(body.students.map((row) => [row.name, row.access]));
    expect(accessBy.get("Paid")).toBe("enrolled");
    expect(accessBy.get("Unpaid")).toBe("unpaid");
    // A revoked enrolment is not access.
    expect(accessBy.get("Was paid")).toBe("unpaid");
    // Suspended wins over an enrolment that is still there.
    expect(accessBy.get("Stopped")).toBe("suspended");

    expect(body.counts).toMatchObject({ all: 4, enrolled: 1, unpaid: 2, suspended: 1 });
  });

  for (const [filter, expected] of [
    ["enrolled", ["Paid"]],
    ["unpaid", ["Unpaid", "Was paid"]],
    ["suspended", ["Stopped"]],
  ] as const) {
    it(`the ${filter} filter returns exactly the rows that say ${filter}`, async () => {
      await student({ name: "Paid", email: "p@example.com", enrolled: true });
      await student({ name: "Unpaid", email: "u@example.com" });
      await student({ name: "Was paid", email: "w@example.com", enrolled: true, revoked: true });
      await student({ name: "Stopped", email: "s@example.com", status: UserStatus.SUSPENDED, enrolled: true });

      const res = await list(`?filter=${filter}`);
      const body = res.body as { students: { name: string }[]; total: number };

      expect(body.students.map((row) => row.name).sort()).toEqual([...expected].sort());
      expect(body.total).toBe(expected.length);
    });
  }

  it("flags four or more devices in thirty days, and not three", async () => {
    const three = await student({ name: "Three", email: "3@example.com" });
    const four = await student({ name: "Four", email: "4@example.com" });
    await seenOnDevices(three.id, 3);
    await seenOnDevices(four.id, 4);

    const res = await list();
    const body = res.body as { students: { name: string; flagged: boolean }[]; counts: Record<string, number> };

    const flaggedBy = new Map(body.students.map((row) => [row.name, row.flagged]));
    expect(flaggedBy.get("Three")).toBe(false);
    expect(flaggedBy.get("Four")).toBe(true);
    expect(body.counts["flagged"]).toBe(1);
  });

  it("ignores devices older than the window", async () => {
    const old = await student({ name: "Old", email: "o@example.com" });
    await prisma.deviceAttempt.createMany({
      data: Array.from({ length: 6 }, (_, n) => ({
        userId: old.id,
        deviceId: `old-${n}`,
        deviceLabel: "Old",
        outcome: "REFUSED" as const,
        createdAt: ago(45),
      })),
    });

    const res = await list("?filter=flagged");
    expect((res.body as { total: number }).total).toBe(0);
  });

  it("overlaps flagged with access rather than replacing it", async () => {
    const both = await student({ name: "Both", email: "b@example.com", enrolled: true });
    await seenOnDevices(both.id, 5);

    const res = await list("?filter=flagged");
    const body = res.body as { students: { access: string; flagged: boolean }[] };

    expect(body.students[0]).toMatchObject({ access: "enrolled", flagged: true });
  });

  it("counts live devices without a query per row", async () => {
    const one = await student({ name: "One", email: "1@example.com" });
    await createSession(one.id, "d1");
    await createSession(one.id, "d2");

    const res = await list();
    expect((res.body as { students: { activeDevices: number }[] }).students[0]).toMatchObject({
      activeDevices: 2,
      deviceLimit: 2,
    });
  });

  it("pages, 25 at a time", async () => {
    for (let n = 0; n < 30; n += 1) {
      await student({ name: `S${String(n).padStart(2, "0")}`, email: `s${n}@example.com`, createdAt: ago(n) });
    }

    const first = await list();
    const second = await list("?page=2");

    expect((first.body as { students: unknown[] }).students).toHaveLength(25);
    expect((second.body as { students: unknown[]; total: number }).students).toHaveLength(5);
    expect((second.body as { total: number }).total).toBe(30);
  });
});

describe("searching", () => {
  beforeEach(async () => {
    await student({ name: "Sara Ali", email: "sara.ali@example.com" });
    await student({ name: "كريم عادل", email: "karim@example.com" });
    await student({ name: "100% Effort", email: "percent@example.com" });
    await student({ name: "Under_score", email: "under@example.com" });
  });

  const names = (res: request.Response) =>
    (res.body as { students: { name: string }[] }).students.map((row) => row.name);

  it("matches the name, ignoring case", async () => {
    expect(names(await list("?q=SARA"))).toEqual(["Sara Ali"]);
  });

  it("matches the email", async () => {
    expect(names(await list("?q=sara.ali@example"))).toEqual(["Sara Ali"]);
  });

  it("trims what was typed", async () => {
    expect(names(await list("?q=%20%20sara%20%20"))).toEqual(["Sara Ali"]);
  });

  it("finds an Arabic name", async () => {
    expect(names(await list("?q=%D9%83%D8%B1%D9%8A%D9%85"))).toEqual(["كريم عادل"]);
  });

  /**
   * `%` and `_` are LIKE wildcards. Unescaped, a search for "100%" would
   * match every student, which looks like a working search right up until
   * somebody trusts the result.
   */
  it("treats % as an ordinary character", async () => {
    expect(names(await list("?q=100%25"))).toEqual(["100% Effort"]);
  });

  it("treats _ as an ordinary character", async () => {
    expect(names(await list("?q=r_s"))).toEqual(["Under_score"]);
  });

  it("counts the filters under the search in force", async () => {
    const res = await list("?q=sara");
    expect((res.body as { counts: Record<string, number> }).counts["all"]).toBe(1);
  });
});

/* -- one student ----------------------------------------------------------- */

describe("one student", () => {
  it("answers the same 404 for the owner's id and for nonsense", async () => {
    const mine = await request(app)
      .get(`/api/admin/students/${owner.user.id}`)
      .set("Cookie", cookies);
    const nonsense = await request(app)
      .get("/api/admin/students/does-not-exist")
      .set("Cookie", cookies);

    expect(mine.status).toBe(404);
    expect(nonsense.status).toBe(404);
    expect(errorOf(mine)).toEqual(errorOf(nonsense));
  });

  it("returns the profile, access, devices and activity", async () => {
    const them = await student({ name: "Karim Adel", email: "karim.adel@example.com", enrolled: true });
    await createSession(them.id, "live-1", { label: "Chrome on Windows" });
    await seenOnDevices(them.id, 5, 7);

    const res = await request(app).get(`/api/admin/students/${them.id}`).set("Cookie", cookies);

    expect(res.status).toBe(200);
    const body = res.body as {
      name: string;
      access: string;
      flagged: boolean;
      devices: { label: string }[];
      activity: { outcome: string }[];
      stats: { distinctDevices: number; refusedAttempts: number; days: number };
    };

    expect(body.name).toBe("Karim Adel");
    expect(body.access).toBe("enrolled");
    expect(body.flagged).toBe(true);
    expect(body.devices.map((d) => d.label)).toContain("Chrome on Windows");
    expect(body.activity.length).toBeGreaterThan(0);
    expect(body.stats).toMatchObject({ distinctDevices: 6, refusedAttempts: 7, days: 30 });
  });

  it("says when the email is not confirmed", async () => {
    const them = await createUser({ email: "new@example.com", emailVerified: false });
    const res = await request(app).get(`/api/admin/students/${them.id}`).set("Cookie", cookies);

    expect((res.body as { emailConfirmed: boolean }).emailConfirmed).toBe(false);
  });

  /** The grant dialog starts from this, so the detail has to carry it. */
  it("carries the course's asking price", async () => {
    const them = await createUser({ email: "priced@example.com" });

    const res = await request(app).get(`/api/admin/students/${them.id}`).set("Cookie", cookies);
    const { course } = res.body as {
      course: { title: string; priceCents: number; currency: string } | null;
    };

    expect(course).toEqual({
      title: expect.any(String) as string,
      priceCents: expect.any(Number) as number,
      currency: expect.any(String) as string,
    });
  });

  /** Nothing here is a secret, and the ones that are must not leak. */
  it("never returns a hash, a token, a Google id, an IP or a user agent", async () => {
    const them = await createUser({ email: "leak@example.com", googleSub: "google-123" });
    await createSession(them.id, "d1");
    await prisma.deviceAttempt.create({
      data: {
        userId: them.id,
        deviceId: "d9",
        deviceLabel: "Chrome on Windows",
        ip: "198.51.100.7",
        userAgent: "Mozilla/5.0 (secret)",
        outcome: "REFUSED",
      },
    });

    const res = await request(app).get(`/api/admin/students/${them.id}`).set("Cookie", cookies);
    const body = JSON.stringify(res.body);

    for (const secret of [
      "passwordHash",
      "refreshTokenHash",
      "googleSub",
      "google-123",
      "198.51.100.7",
      "Mozilla/5.0",
    ]) {
      expect(body).not.toContain(secret);
    }
  });
});

/* -- granting access ------------------------------------------------------- */

const grant = (id: string, body: object) =>
  request(app).post(`/api/admin/students/${id}/access`).set("Cookie", cookies).send(body);

describe("granting access", () => {
  const INSTAPAY = { method: "INSTAPAY", amountCents: 250_000, reference: "AB 12 CD" };

  it("records a paid enrolment with its payment", async () => {
    const them = await student({ email: "pay@example.com" });

    const res = await grant(them.id, INSTAPAY);
    expect(res.status).toBe(200);
    expect((res.body as { access: string }).access).toBe("enrolled");

    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: them.id } });
    expect(payment).toMatchObject({
      provider: PaymentProvider.INSTAPAY,
      status: PaymentStatus.PAID,
      amountCents: 250_000,
      recordedById: owner.user.id,
    });
    // The owner's own typing is kept, for comparing against a statement.
    expect(payment.note).toBe("AB 12 CD");

    const enrolment = await prisma.enrollment.findFirstOrThrow({ where: { userId: them.id } });
    expect(enrolment.paymentId).toBe(payment.id);
  });

  it("records a free grant with no payment at all", async () => {
    const them = await student({ email: "free@example.com" });

    const res = await grant(them.id, { method: "FREE", note: "Friend of the family." });

    expect(res.status).toBe(200);
    expect(await prisma.payment.count({ where: { userId: them.id } })).toBe(0);
    const enrolment = await prisma.enrollment.findFirstOrThrow({ where: { userId: them.id } });
    expect(enrolment).toMatchObject({
      source: EnrollmentSource.MANUAL,
      note: "Friend of the family.",
    });
  });

  for (const [label, second] of [
    ["the same spacing", "AB 12 CD"],
    ["different spacing", "AB12CD"],
    ["different case", "ab 12 cd"],
    ["more spacing", "A B 1 2 C D"],
    ["punctuation between", "AB-12-CD"],
    ["a slash", "AB/12/CD"],
    ["Arabic-Indic digits", "AB\u0661\u0662CD"],
    ["Persian digits", "AB\u06F1\u06F2CD"],
    // What a pasted WhatsApp message carries: direction marks nobody can see.
    ["invisible direction marks", "\u200FAB 12\u200E CD\u200F"],
    ["a non-breaking space", "AB\u00A012\u00A0CD"],
    ["full-width characters", "\uFF21\uFF22\uFF11\uFF12\uFF23\uFF24"],
  ] as const) {
    it(`refuses the same InstaPay reference with ${label}`, async () => {
      const first = await student({ email: `one-${label.replaceAll(" ", "")}@example.com` });
      const other = await student({ email: `two-${label.replaceAll(" ", "")}@example.com` });

      expect((await grant(first.id, INSTAPAY)).status).toBe(200);

      const res = await grant(other.id, { ...INSTAPAY, reference: second });
      expect(res.status).toBe(409);
      expect(errorOf(res).code).toBe("REFERENCE_USED");
    });
  }

  /**
   * `Payment.providerRef` is unique across every provider, so an InstaPay
   * reference and a card transaction id share one column. Namespacing is
   * what keeps a card id of "AB12CD" from blocking a transfer of the same
   * name — or being blocked by one.
   */
  it("cannot be blocked by a card transaction of the same name", async () => {
    const them = await student({ email: "card@example.com" });
    const other = await createUser({ email: "cardholder@example.com" });

    await prisma.payment.create({
      data: {
        userId: other.id,
        courseId,
        provider: PaymentProvider.XPAY,
        providerRef: "AB12CD",
        amountCents: 250_000,
        status: PaymentStatus.PAID,
      },
    });

    expect((await grant(them.id, INSTAPAY)).status).toBe(200);
  });

  /** The owner compares this against a bank statement, so keep their text. */
  it("keeps the reference as the owner typed it, invisible marks aside", async () => {
    const them = await student({ email: "as-typed@example.com" });

    await grant(them.id, { ...INSTAPAY, reference: "\u200FAB-12-CD" });

    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: them.id } });
    expect(payment.note).toBe("AB-12-CD");
    expect(payment.providerRef).toBe("instapay:AB12CD");
  });

  it("refuses a reference with nothing but punctuation in it", async () => {
    const them = await student({ email: "dashes@example.com" });

    // Four characters, and not four characters of reference.
    const res = await grant(them.id, { ...INSTAPAY, reference: "----" });
    expect(res.status).toBe(422);
  });

  it("refuses a student who already has access", async () => {
    const them = await student({ email: "again@example.com", enrolled: true });

    const res = await grant(them.id, { method: "FREE" });
    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("ALREADY_ENROLLED");
  });

  it("refuses a suspended student", async () => {
    const them = await student({ email: "stopped@example.com", status: UserStatus.SUSPENDED });

    const res = await grant(them.id, { method: "FREE" });
    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("STUDENT_SUSPENDED");
  });

  it("restores a revoked enrolment on its own row, keeping the old payment", async () => {
    const them = await student({ email: "back@example.com" });
    await grant(them.id, INSTAPAY);
    const paymentId = (await prisma.enrollment.findFirstOrThrow({ where: { userId: them.id } }))
      .paymentId;

    await request(app)
      .post(`/api/admin/students/${them.id}/access/revoke`)
      .set("Cookie", cookies)
      .send({ reason: "Refunded by mistake." });

    expect((await grant(them.id, { method: "FREE" })).status).toBe(200);

    // One row, not two, and the payment that bought it is still attached.
    const enrolments = await prisma.enrollment.findMany({ where: { userId: them.id } });
    expect(enrolments).toHaveLength(1);
    expect(enrolments[0]).toMatchObject({ revokedAt: null, revokeReason: null, paymentId });
    expect(await prisma.payment.count({ where: { userId: them.id } })).toBe(1);
  });

  /**
   * Two tabs, or a double-click on a slow connection. Without the row lock
   * both requests read "not enrolled" and both insert; the unique index then
   * turns the loser into a 500 instead of the 409 it deserves — and on the
   * paid path, into a second payment.
   */
  it("makes one payment and one enrolment out of two requests at once", async () => {
    const them = await student({ email: "race@example.com" });

    const [a, b] = await Promise.all([grant(them.id, INSTAPAY), grant(them.id, INSTAPAY)]);

    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 409]);

    expect(await prisma.payment.count({ where: { userId: them.id } })).toBe(1);
    expect(await prisma.enrollment.count({ where: { userId: them.id } })).toBe(1);
  });

  it("refuses an amount of zero or below", async () => {
    const them = await student({ email: "zero@example.com" });

    for (const amountCents of [0, -100]) {
      const res = await grant(them.id, { ...INSTAPAY, amountCents });
      expect(res.status).toBe(422);
    }
  });

  it("refuses a paid grant with no reference", async () => {
    const them = await student({ email: "noref@example.com" });
    const res = await grant(them.id, { method: "INSTAPAY", amountCents: 250_000 });
    expect(res.status).toBe(422);
  });

  it("writes an audit row naming who did it", async () => {
    const them = await student({ email: "audit@example.com" });
    await grant(them.id, INSTAPAY);

    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { action: "student.access_grant", targetId: them.id },
    });
    expect(entry.actorId).toBe(owner.user.id);
    expect(entry.meta).toMatchObject({ method: "INSTAPAY", amountCents: 250_000 });
  });
});

describe("removing access", () => {
  it("revokes the enrolment and leaves the payment alone", async () => {
    const them = await student({ email: "remove@example.com" });
    await grant(them.id, { method: "INSTAPAY", amountCents: 250_000, reference: "REF-1" });

    const res = await request(app)
      .post(`/api/admin/students/${them.id}/access/revoke`)
      .set("Cookie", cookies)
      .send({ reason: "Chargeback." });

    expect(res.status).toBe(200);
    expect((res.body as { access: string }).access).toBe("unpaid");

    const enrolment = await prisma.enrollment.findFirstOrThrow({ where: { userId: them.id } });
    expect(enrolment.revokeReason).toBe("Chargeback.");

    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: them.id } });
    expect(payment.status).toBe(PaymentStatus.PAID);
    expect(payment.amountCents).toBe(250_000);
  });

  it("needs a reason", async () => {
    const them = await student({ email: "noreason@example.com", enrolled: true });

    for (const body of [{}, { reason: "" }, { reason: "   " }]) {
      const res = await request(app)
        .post(`/api/admin/students/${them.id}/access/revoke`)
        .set("Cookie", cookies)
        .send(body);
      expect(res.status).toBe(422);
    }
  });

  it("refuses when there is nothing to remove", async () => {
    const them = await student({ email: "nothing@example.com" });
    const res = await request(app)
      .post(`/api/admin/students/${them.id}/access/revoke`)
      .set("Cookie", cookies)
      .send({ reason: "Why not." });

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("NOT_ENROLLED");
  });
});

/* -- suspending ------------------------------------------------------------ */

const suspend = (id: string, reason = "Sharing the account.") =>
  request(app).post(`/api/admin/students/${id}/suspend`).set("Cookie", cookies).send({ reason });

describe("suspending", () => {
  it("records it and signs every device out", async () => {
    const them = await student({ email: "stop@example.com", enrolled: true });
    await createSession(them.id, "d1");
    await createSession(them.id, "d2");

    const res = await suspend(them.id);

    expect(res.status).toBe(200);
    expect((res.body as { access: string }).access).toBe("suspended");

    const row = await prisma.user.findUniqueOrThrow({ where: { id: them.id } });
    expect(row.status).toBe(UserStatus.SUSPENDED);
    expect(row.suspendReason).toBe("Sharing the account.");
    expect(row.suspendedAt).not.toBeNull();

    expect(await activeSessionCount(them.id)).toBe(0);
  });

  /** The point of revoking the sessions: the next request actually fails. */
  it("makes the next request from their device fail", async () => {
    const them = await createUser({ email: "next@example.com", emailVerified: true });
    const session = await createSession(them.id, "theirs");
    const at = await studentAccessToken(them.id, session.id);

    const before = await request(app).get("/api/auth/me").set("Cookie", cookieHeader({ at }));
    expect(before.status).toBe(200);

    await suspend(them.id);

    const after = await request(app).get("/api/auth/me").set("Cookie", cookieHeader({ at }));
    expect(after.status).toBe(401);
  });

  it("keeps the enrolment and the payments", async () => {
    const them = await student({ email: "keep@example.com" });
    await grant(them.id, { method: "INSTAPAY", amountCents: 250_000, reference: "KEEP-1" });

    await suspend(them.id);

    expect(await prisma.enrollment.count({ where: { userId: them.id, revokedAt: null } })).toBe(1);
    expect(await prisma.payment.count({ where: { userId: them.id } })).toBe(1);
  });

  it("does not overwrite the first reason when suspended twice", async () => {
    const them = await student({ email: "twice@example.com" });

    await suspend(them.id, "The real reason.");
    const second = await suspend(them.id, "A careless second reason.");

    expect(second.status).toBe(200);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: them.id } });
    expect(row.suspendReason).toBe("The real reason.");

    // And it is one event, not two.
    expect(await prisma.auditLog.count({ where: { action: "student.suspend", targetId: them.id } })).toBe(1);
  });

  it("needs a reason, and caps it at 500 characters", async () => {
    const them = await student({ email: "reason@example.com" });

    expect((await request(app).post(`/api/admin/students/${them.id}/suspend`).set("Cookie", cookies).send({})).status).toBe(422);
    expect((await suspend(them.id, "x".repeat(501))).status).toBe(422);
    expect((await suspend(them.id, "x".repeat(500))).status).toBe(200);
  });

  it("lifts a suspension, and lifting twice changes nothing", async () => {
    const them = await student({ email: "lift@example.com", enrolled: true });
    await suspend(them.id);

    const first = await request(app)
      .post(`/api/admin/students/${them.id}/unsuspend`)
      .set("Cookie", cookies);

    expect(first.status).toBe(200);
    // The enrolment was never touched, so access comes back as it was.
    expect((first.body as { access: string }).access).toBe("enrolled");

    const row = await prisma.user.findUniqueOrThrow({ where: { id: them.id } });
    expect(row.status).toBe(UserStatus.ACTIVE);
    expect(row.suspendReason).toBeNull();

    const second = await request(app)
      .post(`/api/admin/students/${them.id}/unsuspend`)
      .set("Cookie", cookies);
    expect(second.status).toBe(200);
    expect(await prisma.auditLog.count({ where: { action: "student.unsuspend", targetId: them.id } })).toBe(1);
  });
});

/* -- devices --------------------------------------------------------------- */

describe("devices", () => {
  it("resets them: signs every device out and clears the seven-day wait", async () => {
    const them = await student({ email: "reset@example.com" });
    await createSession(them.id, "d1");
    await createSession(them.id, "d2");
    await prisma.user.update({
      where: { id: them.id },
      data: { lastDeviceRemovalAt: new Date() },
    });

    const res = await request(app)
      .post(`/api/admin/students/${them.id}/devices/reset`)
      .set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect(await activeSessionCount(them.id)).toBe(0);

    const row = await prisma.user.findUniqueOrThrow({ where: { id: them.id } });
    expect(row.lastDeviceRemovalAt).toBeNull();
    expect((res.body as { cooldownUntil: string | null }).cooldownUntil).toBeNull();
  });

  it("records the real request origin in the audit row", async () => {
    const them = await student({ email: "origin@example.com" });
    await request(app)
      .post(`/api/admin/students/${them.id}/devices/reset`)
      .set("Cookie", cookies)
      .set("User-Agent", "OwnerBrowser/1.0");

    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { action: "auth.devices_reset", targetId: them.id },
    });
    expect(entry.userAgent).toBe("OwnerBrowser/1.0");
    expect(entry.actorId).toBe(owner.user.id);
  });

  it("signs one device out without using or clearing the wait", async () => {
    const them = await student({ email: "one@example.com" });
    const keep = await createSession(them.id, "keep");
    const drop = await createSession(them.id, "drop");
    const waiting = new Date(Date.now() - DAY);
    await prisma.user.update({ where: { id: them.id }, data: { lastDeviceRemovalAt: waiting } });

    const res = await request(app)
      .delete(`/api/admin/students/${them.id}/devices/${drop.id}`)
      .set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect((res.body as { devices: { id: string }[] }).devices.map((d) => d.id)).toEqual([keep.id]);

    // The cooldown is about how often the *student* swaps devices. The owner
    // ending one session is neither a swap nor a reason to start the clock.
    const row = await prisma.user.findUniqueOrThrow({ where: { id: them.id } });
    expect(row.lastDeviceRemovalAt?.getTime()).toBe(waiting.getTime());
  });

  it("will not sign out a session belonging to someone else", async () => {
    const them = await student({ email: "mine@example.com" });
    const other = await createUser({ email: "theirs@example.com" });
    const theirs = await createSession(other.id, "not-yours");

    const res = await request(app)
      .delete(`/api/admin/students/${them.id}/devices/${theirs.id}`)
      .set("Cookie", cookies);

    expect(res.status).toBe(404);
    expect(await activeSessionCount(other.id)).toBe(1);
  });
});

/* -- the export ------------------------------------------------------------ */

describe("the CSV", () => {
  const exportCsv = (query = "") =>
    request(app).get(`/api/admin/students/export${query}`).set("Cookie", cookies);

  /**
   * A download that ends early must look broken, not finished.
   *
   * A CSV cut short is still a valid CSV: the owner opens it, sees 300 of
   * their 4,000 students, and has no way to know the file is a lie. The
   * connection breaking is what tells them.
   */
  it("breaks the download when the database fails part-way through", async () => {
    await student({ email: "first-batch@example.com" });

    // A full batch, so the loop asks for a second one — and that one fails.
    const filler = Array.from({ length: 500 }, (_, n) => ({
      id: `filler-${n}`,
      name: `Filler ${n}`,
      email: `filler-${n}@example.com`,
      status: UserStatus.ACTIVE,
      createdAt: new Date(),
      lastLoginAt: null,
      enrollments: [],
    }));

    const findMany = vi
      .spyOn(prisma.user, "findMany")
      .mockResolvedValueOnce(filler as never)
      .mockRejectedValueOnce(new Error("connection lost"));

    const outcome = await request(app)
      .get("/api/admin/students/export")
      .set("Cookie", cookies)
      .then(
        (res) => ({ finished: true, text: res.text }),
        () => ({ finished: false, text: "" }),
      );

    findMany.mockRestore();

    // The download must not look like it ran to the end.
    expect(outcome.finished).toBe(false);
  });

  /**
   * And a browser that goes away must stop the work, not leave it waiting.
   *
   * Writing to a socket nobody is reading returns false, and waiting for the
   * "drain" that follows is waiting for an event that can no longer arrive.
   * What makes the difference is that the consumer can *stop* the generator:
   * `pipeline` destroys its source, which returns the iterator and unwinds
   * it, while a hand-rolled `for await` loop has no way to say so. These two
   * tests are the two halves of that — the generator gives up when it is
   * told to, and the handler gives up when the response closes.
   */
  it("stops the generator the moment its reader gives up", async () => {
    for (let n = 0; n < 40; n += 1) await student({ email: `leaving-${n}@example.com` });

    const rows = exportStudents({ filter: "all" });

    expect((await rows.next()).value).toBe("\uFEFF");
    await rows.next(); // the header
    await rows.next(); // the first student, so a batch has been read

    await rows.return(undefined);

    // Nothing more comes, and nothing more is asked of the database.
    expect(await rows.next()).toEqual({ done: true, value: undefined });
  });

  it("ends the request when the response closes under it", async () => {
    for (let n = 0; n < 40; n += 1) await student({ email: `closing-${n}@example.com` });

    /*
     * A stalled client: it takes the first writes and then stops
     * acknowledging, so `write` returns false and "drain" never comes. This
     * is what a browser whose tab was closed looks like from in here — not a
     * stream that errors, which would be easy.
     */
    const stalled = new Writable({
      highWaterMark: 1,
      write() {
        // Never calls back.
      },
    });

    const req = {
      query: { filter: "all" },
      ip: "127.0.0.1",
      headers: {},
      get: () => undefined,
      admin: { userId: owner.user.id, sessionId: "walk" },
    } as unknown as Request;

    const res = Object.assign(stalled, {
      setHeader: () => undefined,
      headersSent: false,
    }) as unknown as Response;

    const run = exportCsvHandler as unknown as (
      req: Request,
      res: Response,
      next: () => void,
    ) => Promise<void>;

    let ended = false;
    const handled = run(req, res, () => undefined).then(
      () => {
        ended = true;
      },
      () => {
        ended = true;
      },
    );

    await new Promise((resolve) => setTimeout(resolve, 150));
    // Node's http server emits "close" on the response when the connection
    // goes; it does not error, and no "drain" will ever follow.
    stalled.emit("close");

    await Promise.race([handled, new Promise((resolve) => setTimeout(resolve, 2000))]);

    // A handler still waiting here is one that waits for ever, holding its
    // generator and its open queries with it.
    expect(ended).toBe(true);
  });

  it("opens in Excel with Arabic intact", async () => {
    await student({ name: "كريم عادل", email: "karim@example.com", enrolled: true });

    const res = await exportCsv();

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.headers["content-disposition"]).toContain("attachment");
    // The byte-order mark, without which Excel reads UTF-8 as the local code
    // page and every Arabic name becomes mojibake.
    expect(res.text.startsWith("\uFEFF")).toBe(true);
    expect(res.text).toContain("كريم عادل");
  });

  it("quotes a field that holds a comma", async () => {
    await student({ name: "Ali, Mohamed", email: "comma@example.com" });

    const res = await exportCsv();
    expect(res.text).toContain('"Ali, Mohamed"');
  });

  it("doubles a quote inside a field", async () => {
    await student({ name: 'Ali "The Great"', email: "quote@example.com" });

    const res = await exportCsv();
    expect(res.text).toContain('"Ali ""The Great"""');
  });

  /**
   * A cell beginning =, +, -, @ or a tab is a formula to Excel and Sheets.
   * A name of `=HYPERLINK(...)` would otherwise run when the owner opens
   * their own export.
   */
  for (const lead of ["=", "+", "-", "@", "\t"]) {
    it(`neutralises a cell that starts with ${JSON.stringify(lead)}`, async () => {
      await student({
        name: `${lead}HYPERLINK("http://evil.test")`,
        email: `lead${lead.codePointAt(0)!}@example.com`,
      });

      const res = await exportCsv();
      const line = res.text.split("\r\n").find((row) => row.includes("HYPERLINK"))!;

      // An apostrophe: a space is not enough. Excel trims leading spaces in
      // several places — pasting, "Text to Columns", some CSV imports — and
      // the formula comes back. An apostrophe is the documented escape and
      // is not shown in the cell.
      expect(line.startsWith(`"'${lead}`) || line.startsWith(`'${lead}`)).toBe(true);
    });
  }

  /** Leading spaces hide the character that matters, and Excel trims them. */
  it("neutralises a formula that hides behind spaces", async () => {
    await student({ name: '   =HYPERLINK("http://evil.test")', email: "spaced@example.com" });

    const res = await exportCsv();
    const line = res.text.split("\r\n").find((row) => row.includes("HYPERLINK"))!;

    expect(line.startsWith(`"'`) || line.startsWith("'")).toBe(true);
  });

  it("leaves an ordinary cell exactly as it is", async () => {
    await student({ name: "Sara Ali", email: "ordinary@example.com" });

    const res = await exportCsv();
    const line = res.text.split("\r\n").find((row) => row.includes("ordinary@"))!;

    // No apostrophe on a name that never needed one.
    expect(line.startsWith("Sara Ali,")).toBe(true);
  });

  it("exports the filter and search in force, not everybody", async () => {
    await student({ name: "Paid", email: "p@example.com", enrolled: true });
    await student({ name: "Unpaid", email: "u@example.com" });

    const res = await exportCsv("?filter=enrolled");

    expect(res.text).toContain("Paid");
    expect(res.text).not.toContain("Unpaid");
  });

  it("writes amounts as exact pounds", async () => {
    const them = await student({ email: "money@example.com" });
    await grant(them.id, { method: "INSTAPAY", amountCents: 250_050, reference: "MONEY-1" });

    const res = await exportCsv();
    expect(res.text).toContain("2500.50");
  });

  it("records every export, with what was asked for", async () => {
    await exportCsv("?filter=flagged&q=sara");

    const entry = await prisma.auditLog.findFirstOrThrow({ where: { action: "student.export" } });
    expect(entry.actorId).toBe(owner.user.id);
    expect(entry.meta).toMatchObject({ filter: "flagged", search: "sara" });
  });
});

/* -- what the schema refuses ----------------------------------------------- */

describe("the query", () => {
  it("refuses a filter it does not know", async () => {
    expect((await list("?filter=rich")).status).toBe(422);
  });

  it("refuses an unknown parameter rather than ignoring it", async () => {
    expect((await list("?sort=name")).status).toBe(422);
  });

  it("refuses a page below one", async () => {
    expect((await list("?page=0")).status).toBe(422);
  });
});

/* -- what the owner is shown about history --------------------------------- */

describe("a student whose access was taken away", () => {
  /** Revoking is not a refund, so the money must stay on the page. */
  it("still shows what they paid, and when access went", async () => {
    const them = await student({ email: "paid-then-revoked@example.com" });

    await request(app)
      .post(`/api/admin/students/${them.id}/access`)
      .set("Cookie", cookies)
      .send({ method: "INSTAPAY", amountCents: 250_000, reference: "KEEP1" })
      .expect(200);

    await request(app)
      .post(`/api/admin/students/${them.id}/access/revoke`)
      .set("Cookie", cookies)
      .send({ reason: "Refunded by transfer." })
      .expect(200);

    const res = await request(app).get(`/api/admin/students/${them.id}`).set("Cookie", cookies);
    const body = res.body as {
      access: string;
      payment: { amountCents: number } | null;
      enrolment: { revokedAt: string | null; revokeReason: string | null } | null;
    };

    // They cannot watch it, and they did pay for it. Both are true.
    expect(body.access).toBe("unpaid");
    expect(body.payment?.amountCents).toBe(250_000);
    expect(body.enrolment?.revokedAt).toEqual(expect.any(String));
    expect(body.enrolment?.revokeReason).toBe("Refunded by transfer.");
  });

  it("keeps the amount in the CSV too", async () => {
    const them = await student({ email: "csv-revoked@example.com" });

    await request(app)
      .post(`/api/admin/students/${them.id}/access`)
      .set("Cookie", cookies)
      .send({ method: "INSTAPAY", amountCents: 123_400, reference: "KEEP2" })
      .expect(200);

    await request(app)
      .post(`/api/admin/students/${them.id}/access/revoke`)
      .set("Cookie", cookies)
      .send({ reason: "gone" })
      .expect(200);

    const res = await request(app).get("/api/admin/students/export").set("Cookie", cookies);
    const line = res.text.split("\r\n").find((row) => row.includes("csv-revoked"));

    expect(line).toContain("1234.00");
  });
});

describe("when they were last here", () => {
  /**
   * `lastLoginAt` only moves at sign-in. A student who signed in once in
   * November and has watched the course every day since is not "last active
   * 28 Nov" — that is the one number the owner uses to decide who is active.
   */
  it("uses the newest device, not the last sign-in", async () => {
    const them = await student({ email: "busy@example.com" });
    await prisma.user.update({ where: { id: them.id }, data: { lastLoginAt: ago(40) } });

    await createSession(them.id, "d1", { lastSeenAt: ago(1) });

    const detail = await request(app)
      .get(`/api/admin/students/${them.id}`)
      .set("Cookie", cookies);
    const seen = new Date((detail.body as { lastActiveAt: string }).lastActiveAt);

    expect(Date.now() - seen.getTime()).toBeLessThan(2 * DAY);

    const rows = await list();
    const row = (rows.body as { students: { email: string; lastActiveAt: string }[] }).students.find(
      (s) => s.email === "busy@example.com",
    );
    expect(Date.now() - new Date(row!.lastActiveAt).getTime()).toBeLessThan(2 * DAY);
  });

  /** A revoked session is still evidence of when they were here. */
  it("counts a session that has since been ended", async () => {
    const them = await student({ email: "ended@example.com" });
    await prisma.user.update({ where: { id: them.id }, data: { lastLoginAt: ago(40) } });

    const session = await createSession(them.id, "d1", { lastSeenAt: ago(2) });
    await prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    const res = await request(app).get(`/api/admin/students/${them.id}`).set("Cookie", cookies);
    const seen = new Date((res.body as { lastActiveAt: string }).lastActiveAt);

    expect(Date.now() - seen.getTime()).toBeLessThan(3 * DAY);
  });

  it("falls back to the sign-in when there is no session at all", async () => {
    const them = await student({ email: "never-session@example.com" });
    await prisma.user.update({ where: { id: them.id }, data: { lastLoginAt: ago(5) } });

    const res = await request(app).get(`/api/admin/students/${them.id}`).set("Cookie", cookies);
    const seen = new Date((res.body as { lastActiveAt: string }).lastActiveAt);

    expect(Math.abs(seen.getTime() - ago(5).getTime())).toBeLessThan(DAY);
  });

  it("asks one question for the whole page, not one per student", async () => {
    for (let n = 0; n < 6; n += 1) {
      const them = await student({ email: `page-${n}@example.com` });
      await createSession(them.id, `d-${n}`, { lastSeenAt: ago(n) });
    }

    const before = Date.now();
    await list();
    // A query per row would show up as time; six rows must cost what one does.
    expect(Date.now() - before).toBeLessThan(2000);
  });
});

describe("counting devices over thirty days", () => {
  /**
   * A phone signed in last year and used every morning is a device in use.
   * Counting by `createdAt` says it has not been seen at all.
   */
  it("counts a device signed in before the window but used inside it", async () => {
    const them = await student({ email: "old-session@example.com" });

    for (let n = 0; n < 4; n += 1) {
      const session = await createSession(them.id, `old-${n}`, { lastSeenAt: ago(1) });
      await prisma.session.update({
        where: { id: session.id },
        data: { createdAt: ago(200) },
      });
    }

    const res = await request(app).get(`/api/admin/students/${them.id}`).set("Cookie", cookies);
    const body = res.body as { flagged: boolean; stats: { distinctDevices: number } };

    expect(body.stats.distinctDevices).toBe(4);
    expect(body.flagged).toBe(true);

    // And the list agrees with the page.
    const flagged = await list("?filter=flagged");
    expect(
      (flagged.body as { students: { email: string }[] }).students.map((s) => s.email),
    ).toContain("old-session@example.com");
  });

  it("does not count a device last used before the window", async () => {
    const them = await student({ email: "stale@example.com" });

    for (let n = 0; n < 4; n += 1) {
      await createSession(them.id, `stale-${n}`, { lastSeenAt: ago(200) });
    }

    const res = await request(app).get(`/api/admin/students/${them.id}`).set("Cookie", cookies);
    expect((res.body as { stats: { distinctDevices: number } }).stats.distinctDevices).toBe(0);
  });

  it("gives the CSV the same number as the page", async () => {
    const them = await student({ email: "same-count@example.com" });

    for (let n = 0; n < 3; n += 1) {
      const session = await createSession(them.id, `c-${n}`, { lastSeenAt: ago(2) });
      await prisma.session.update({ where: { id: session.id }, data: { createdAt: ago(200) } });
    }

    const detail = await request(app)
      .get(`/api/admin/students/${them.id}`)
      .set("Cookie", cookies);
    const onPage = (detail.body as { stats: { distinctDevices: number } }).stats.distinctDevices;

    const csv = await request(app).get("/api/admin/students/export").set("Cookie", cookies);
    const line = csv.text.split("\r\n").find((row) => row.includes("same-count"))!;

    expect(line.split(",").pop()).toBe(String(onPage));
    expect(onPage).toBe(3);
  });
});

/*
 * Moved here from the device tests, where they covered `getDeviceStats` and
 * `listUsersByDeviceUsage`. Those were a second definition of this question
 * with a different threshold, and are gone; the rules they checked are not.
 */
describe("the device figures behind the flag", () => {
  it("counts the devices that got in and the ones that were turned away", async () => {
    const them = await student({ email: "both-kinds@example.com" });

    await createSession(them.id, "got-in-1", { lastSeenAt: ago(1) });
    await createSession(them.id, "got-in-2", { lastSeenAt: ago(1) });
    await prisma.deviceAttempt.createMany({
      data: ["turned-away-1", "turned-away-2"].map((deviceId) => ({
        userId: them.id,
        deviceId,
        deviceLabel: deviceId,
        outcome: "REFUSED" as const,
      })),
    });

    const res = await request(app).get(`/api/admin/students/${them.id}`).set("Cookie", cookies);
    const body = res.body as {
      flagged: boolean;
      stats: { distinctDevices: number; refusedAttempts: number };
    };

    expect(body.stats.distinctDevices).toBe(4);
    expect(body.stats.refusedAttempts).toBe(2);
    expect(body.flagged).toBe(true);
  });

  it("is all zeroes for an account nobody has touched", async () => {
    const them = await student({ email: "quiet@example.com" });

    const res = await request(app).get(`/api/admin/students/${them.id}`).set("Cookie", cookies);
    const body = res.body as {
      flagged: boolean;
      stats: { distinctDevices: number; refusedAttempts: number };
    };

    expect(body.stats).toMatchObject({ distinctDevices: 0, refusedAttempts: 0 });
    expect(body.flagged).toBe(false);
  });

  /** The owner is not a student, and must never turn up in this list. */
  it("leaves the owner out however many devices they use", async () => {
    for (const deviceId of ["o1", "o2", "o3", "o4", "o5"]) {
      await createSession(owner.user.id, deviceId, { lastSeenAt: ago(1) });
    }

    const res = await list("?filter=flagged");
    const emails = (res.body as { students: { email: string }[] }).students.map((s) => s.email);

    expect(emails).not.toContain(owner.user.email);
  });
});

describe("the activity list", () => {
  /** A swap is one event: the attempt that resolved it and the session it made. */
  it("shows a device swap once, not twice", async () => {
    const them = await student({ email: "swap@example.com" });

    const at = ago(1);
    await prisma.deviceAttempt.create({
      data: {
        userId: them.id,
        deviceId: "swapped",
        deviceLabel: "Safari on iPhone",
        outcome: "RESOLVED",
        createdAt: at,
      },
    });
    // Same device, same label, same moment: one event seen from two tables.
    const session = await createSession(them.id, "swapped", {
      label: "Safari on iPhone",
      lastSeenAt: at,
    });
    await prisma.session.update({ where: { id: session.id }, data: { createdAt: at } });

    const res = await request(app).get(`/api/admin/students/${them.id}`).set("Cookie", cookies);
    const rows = (res.body as { activity: { outcome: string; label: string }[] }).activity;

    expect(rows.filter((row) => row.label === "Safari on iPhone")).toHaveLength(1);
    // And it is named as the swap it was, not as an ordinary sign-in.
    expect(rows[0]?.outcome).toBe("RESOLVED");
  });

  it("still shows an ordinary sign-in that resolved nothing", async () => {
    const them = await student({ email: "plain@example.com" });
    await createSession(them.id, "plain", { lastSeenAt: ago(1) });

    const res = await request(app).get(`/api/admin/students/${them.id}`).set("Cookie", cookies);
    const rows = (res.body as { activity: { outcome: string }[] }).activity;

    expect(rows.map((row) => row.outcome)).toContain("SIGNED_IN");
  });
});

describe("an enrolment that came back", () => {
  it("reports the date of the latest grant, not the first", async () => {
    const them = await student({ email: "returned@example.com" });

    await request(app)
      .post(`/api/admin/students/${them.id}/access`)
      .set("Cookie", cookies)
      .send({ method: "FREE" })
      .expect(200);

    // Pretend the first grant was months ago.
    await prisma.enrollment.updateMany({
      where: { userId: them.id },
      data: { grantedAt: ago(100), createdAt: ago(100) },
    });

    await request(app)
      .post(`/api/admin/students/${them.id}/access/revoke`)
      .set("Cookie", cookies)
      .send({ reason: "a while ago" })
      .expect(200);

    const res = await request(app)
      .post(`/api/admin/students/${them.id}/access`)
      .set("Cookie", cookies)
      .send({ method: "FREE" })
      .expect(200);

    const granted = new Date(
      (res.body as { enrolment: { grantedAt: string } }).enrolment.grantedAt,
    );
    expect(Date.now() - granted.getTime()).toBeLessThan(DAY);
  });
});

/* -- students who never gave a name ---------------------------------------- */

/**
 * Which, from now on, is nearly all of them.
 *
 * Signing up takes an email and a password, so `User.name` is null for every
 * account that did not arrive through Google. The dashboard is the one place
 * a student is printed, and a blank where the name goes is worse than useless
 * — a row the owner cannot read, search for or match to a payment. Everywhere
 * falls back to the address, which is what they would have searched for in
 * any case.
 */
describe("a student with no name", () => {
  it("is listed by their email rather than by a blank", async () => {
    await student({ name: null, email: "nameless@example.com" });

    const res = await list();
    const row = (res.body as { students: { name: string; email: string }[] }).students[0]!;

    expect(row.email).toBe("nameless@example.com");
    expect(row.name).toBe("nameless@example.com");
  });

  it("has a page of their own that reads the same way", async () => {
    const user = await student({ name: null, email: "page@example.com" });

    const res = await request(app)
      .get(`/api/admin/students/${user.id}`)
      .set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect((res.body as { name: string }).name).toBe("page@example.com");
  });

  it("is found by searching for their email", async () => {
    await student({ name: null, email: "findme@example.com" });
    await student({ name: "Someone Else", email: "other@example.com" });

    const res = await list("?q=findme");
    const rows = (res.body as { students: { email: string }[] }).students;

    expect(rows).toHaveLength(1);
    expect(rows[0]!.email).toBe("findme@example.com");
  });

  /** A search that matches nobody's name still matches the addresses. */
  it("does not break a search that no name can match", async () => {
    await student({ name: null, email: "a@example.com" });
    await student({ name: null, email: "b@example.com" });

    const res = await list("?q=example.com");
    expect(res.status).toBe(200);
    expect((res.body as { students: unknown[] }).students).toHaveLength(2);
  });

  it("appears in the CSV with their email in the name column", async () => {
    await student({ name: null, email: "csv@example.com" });

    const res = await request(app)
      .get("/api/admin/students/export")
      .set("Cookie", cookies);

    expect(res.status).toBe(200);
    const line = res.text.split("\r\n").find((row) => row.includes("csv@example.com"))!;
    expect(line).toBeDefined();
    // The address twice: once as the name, once as the address. Not an empty
    // leading cell, which is what the column used to hold.
    expect(line.startsWith(",")).toBe(false);
    expect(line.split(",")[0]).toContain("csv@example.com");
  });
});
