/**
 * The payments list.
 *
 * The page is a record, not a queue: nothing here approves, refuses or
 * records anything, and the test at the end of this file is there to keep it
 * that way when the payment stage arrives and the temptation is to add one
 * small write to a route that already has the row in hand.
 */

import { PaymentProvider, PaymentStatus } from "@prisma/client";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  adminCookies,
  createCourse,
  createUser,
  errorOf,
  resetDatabase,
  setUpOwner,
  type OwnerAccount,
} from "./setup/helpers.js";

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

async function signedIn(): Promise<{ owner: OwnerAccount; cookies: string }> {
  const owner = await setUpOwner();
  const cookies = await adminCookies(owner);
  await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });
  return { owner, cookies };
}

type PaymentBody = {
  payments: {
    id: string;
    studentId: string;
    email: string;
    amountCents: number;
    provider: string;
    couponCode: string | null;
    reference: string | null;
    at: string;
    status: string;
  }[];
  total: number;
  page: number;
  pageSize: number;
  counts: { all: number; pending: number; paid: number; failed: number };
  month: { takenCents: number; count: number; currency: string };
};

/** One payment, in whatever state the test needs it. */
async function pay(
  courseId: string,
  options: {
    email: string;
    amountCents?: number;
    status?: PaymentStatus;
    provider?: PaymentProvider;
    ref?: string | null;
    at?: Date;
    couponId?: string;
  },
) {
  const user = await createUser({ email: options.email, emailVerified: true });
  const status = options.status ?? PaymentStatus.PAID;
  const at = options.at ?? new Date();

  return prisma.payment.create({
    data: {
      userId: user.id,
      courseId,
      provider: options.provider ?? PaymentProvider.XPAY,
      providerRef: options.ref === null ? null : (options.ref ?? `ref-${user.id.slice(-8)}`),
      amountCents: options.amountCents ?? 400_000,
      status,
      paidAt: status === PaymentStatus.PAID ? at : null,
      createdAt: at,
      ...(options.couponId === undefined ? {} : { couponId: options.couponId }),
    },
  });
}

describe("GET /api/admin/payments", () => {
  it("lists every payment, newest first, with what the page shows", async () => {
    const { cookies } = await signedIn();
    const course = await createCourse();

    const older = new Date(Date.now() - 60 * 60 * 1000);
    await pay(course.id, { email: "older@example.com", at: older, ref: "1049" });
    await pay(course.id, { email: "newer@example.com", ref: "1050", provider: PaymentProvider.INSTAPAY });

    const res = await request(app).get("/api/admin/payments").set("Cookie", cookies);
    expect(res.status).toBe(200);

    const body = res.body as PaymentBody;
    expect(body.total).toBe(2);
    expect(body.payments.map((row) => row.email)).toEqual([
      "newer@example.com",
      "older@example.com",
    ]);

    const [first] = body.payments;
    expect(first?.reference).toBe("1050");
    expect(first?.provider).toBe("INSTAPAY");
    expect(first?.amountCents).toBe(400_000);
    expect(first?.status).toBe("PAID");
    // The email opens the student, so the id has to come with it.
    expect(first?.studentId).toMatch(/\S/);
  });

  it("counts every tab, and every payment is in exactly one of them", async () => {
    const { cookies } = await signedIn();
    const course = await createCourse();

    await pay(course.id, { email: "paid1@example.com" });
    await pay(course.id, { email: "paid2@example.com" });
    await pay(course.id, { email: "waiting@example.com", status: PaymentStatus.PENDING });
    await pay(course.id, { email: "refused@example.com", status: PaymentStatus.FAILED });
    await pay(course.id, { email: "gone@example.com", status: PaymentStatus.CANCELLED });
    await pay(course.id, { email: "back@example.com", status: PaymentStatus.REFUNDED });

    const res = await request(app).get("/api/admin/payments").set("Cookie", cookies);
    const { counts } = res.body as PaymentBody;

    expect(counts.all).toBe(6);
    expect(counts.pending).toBe(1);
    expect(counts.paid).toBe(2);
    expect(counts.failed).toBe(3);
    expect(counts.pending + counts.paid + counts.failed).toBe(counts.all);
  });

  it("shows one tab at a time", async () => {
    const { cookies } = await signedIn();
    const course = await createCourse();

    await pay(course.id, { email: "paid@example.com" });
    await pay(course.id, { email: "waiting@example.com", status: PaymentStatus.PENDING });

    const res = await request(app)
      .get("/api/admin/payments")
      .query({ tab: "pending" })
      .set("Cookie", cookies);

    const body = res.body as PaymentBody;
    expect(body.total).toBe(1);
    expect(body.payments[0]?.email).toBe("waiting@example.com");
    // The counts stay the whole picture, so the tabs can be read from them.
    expect(body.counts.all).toBe(2);
  });

  it("finds a payment by the number its student quotes", async () => {
    const { cookies } = await signedIn();
    const course = await createCourse();
    await pay(course.id, { email: "sara@example.com" });
    await pay(course.id, { email: "omar@example.com" });
    const his = await prisma.payment.findFirstOrThrow({
      where: { user: { email: "omar@example.com" } },
    });

    for (const q of [String(his.orderNumber), `#${String(his.orderNumber)}`]) {
      const found = await request(app)
        .get("/api/admin/payments")
        .query({ q })
        .set("Cookie", cookies)
        .expect(200);
      const rows = (found.body as PaymentBody).payments;
      expect(rows.map((row) => row.email)).toEqual(["omar@example.com"]);
      expect(rows[0]).toMatchObject({ orderNumber: his.orderNumber });
    }
    // A telephone number is not an order, and not an error.
    await request(app)
      .get("/api/admin/payments")
      .query({ q: "201500000000" })
      .set("Cookie", cookies)
      .expect(200);
  });

  it("searches an email or an order reference, and nothing else", async () => {
    const { cookies } = await signedIn();
    const course = await createCourse();

    await pay(course.id, { email: "sara@example.com", ref: "1051" });
    await pay(course.id, { email: "omar@example.com", ref: "2200" });

    const byEmail = await request(app)
      .get("/api/admin/payments")
      .query({ q: "SARA" })
      .set("Cookie", cookies);
    expect((byEmail.body as PaymentBody).payments.map((row) => row.email)).toEqual([
      "sara@example.com",
    ]);

    const byRef = await request(app)
      .get("/api/admin/payments")
      .query({ q: "2200" })
      .set("Cookie", cookies);
    expect((byRef.body as PaymentBody).payments.map((row) => row.email)).toEqual([
      "omar@example.com",
    ]);

    // The counts follow the search, so a tab never promises rows it has not got.
    expect((byRef.body as PaymentBody).counts.all).toBe(1);
  });

  it("pages, in a fixed order", async () => {
    const { cookies } = await signedIn();
    const course = await createCourse();

    const at = new Date();
    for (let n = 0; n < 30; n += 1) {
      await pay(course.id, { email: `s${String(n)}@example.com`, at, ref: `r${String(n)}` });
    }

    const one = await request(app).get("/api/admin/payments").set("Cookie", cookies);
    const two = await request(app)
      .get("/api/admin/payments")
      .query({ page: 2 })
      .set("Cookie", cookies);

    const first = one.body as PaymentBody;
    const second = two.body as PaymentBody;

    expect(first.payments).toHaveLength(25);
    expect(second.payments).toHaveLength(5);
    expect(first.total).toBe(30);

    // Every payment was recorded at the same instant, so only the tie-break
    // keeps a row off both pages.
    const ids = new Set([...first.payments, ...second.payments].map((row) => row.id));
    expect(ids.size).toBe(30);
  });

  it("shows the coupon that was used", async () => {
    const { cookies, owner } = await signedIn();
    const course = await createCourse();
    const coupon = await prisma.coupon.create({
      data: { code: "FRIENDS", percentOff: 10, createdById: owner.user.id },
    });

    await pay(course.id, { email: "sara@example.com", couponId: coupon.id });

    const res = await request(app).get("/api/admin/payments").set("Cookie", cookies);
    expect((res.body as PaymentBody).payments[0]?.couponCode).toBe("FRIENDS");
  });

  it("refuses a query it does not understand, rather than ignoring it", async () => {
    const { cookies } = await signedIn();

    const res = await request(app)
      .get("/api/admin/payments")
      .query({ tab: "approved" })
      .set("Cookie", cookies);

    expect(res.status).toBe(422);
    expect(errorOf(res).code).toBe("VALIDATION_FAILED");
  });

  /*
   * This block used to be called "offers no way to approve or refuse
   * anything", and it was true: before the payment stage there were no such
   * routes. The stage adds exactly two, for the owner to settle a bank
   * transfer by hand, so the old assertion now describes a world that has
   * gone.
   *
   * It is rewritten rather than deleted, and to a stronger rule than it had:
   * the two new routes exist, every other spelling is still a 404, and
   * neither will touch a payment that is not a transfer waiting to be
   * settled. That last part is the one worth guarding — "approve" on a card
   * payment, or on one already settled, must refuse rather than open the
   * course a second time.
   */
  it("opens nothing it was not asked to, and 404s every other spelling", async () => {
    const { cookies } = await signedIn();
    const course = await createCourse();
    // A card payment, not a transfer: approving it by hand is meaningless.
    const payment = await pay(course.id, {
      email: "waiting@example.com",
      status: PaymentStatus.PENDING,
    });

    for (const path of [
      "/api/admin/payments",
      `/api/admin/payments/${payment.id}`,
      `/api/admin/payments/${payment.id}/reject`,
    ]) {
      const res = await request(app).post(path).set("Cookie", cookies).send({});
      expect(res.status, `POST ${path}`).toBe(404);
    }

    // The two that do exist refuse this payment, and say so.
    for (const verb of ["approve", "refuse"]) {
      const res = await request(app)
        .post(`/api/admin/payments/${payment.id}/${verb}`)
        .set("Cookie", cookies)
        .send(verb === "refuse" ? { reason: "not a transfer" } : {});
      expect(res.status, `POST ${verb}`).toBe(409);
    }

    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(after.status).toBe(PaymentStatus.PENDING);
    expect(after.paidAt).toBeNull();
    expect(await prisma.enrollment.count({ where: { courseId: course.id } })).toBe(0);
  });

  it("lets nobody but the owner near the two that do exist", async () => {
    const course = await createCourse();
    const payment = await pay(course.id, {
      email: "waiting2@example.com",
      status: PaymentStatus.PENDING,
    });

    for (const verb of ["approve", "refuse"]) {
      // A visitor, with no cookie at all.
      const visitor = await request(app)
        .post(`/api/admin/payments/${payment.id}/${verb}`)
        .send({});
      expect(visitor.status, `visitor ${verb}`).toBe(401);
    }

    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(after.status).toBe(PaymentStatus.PENDING);
  });
});
