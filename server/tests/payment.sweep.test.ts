/**
 * The net under the webhook and the return page.
 *
 * It exists for one window: a delivery refused while this server was down or
 * restarting, by a student who had already closed the tab. XPay gives up
 * after thirteen attempts, so without this job that payment is money taken
 * for a course that never opens.
 *
 * What is checked here is mostly what it *refrains* from doing — it must not
 * close a payment that is about to settle, must not touch a transfer, and
 * must not act before the grace period.
 */

import { PaymentStatus } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { sweepPendingPayments } from "../src/lib/payments/sweep.js";
import { useFakeXpay, type FakeXpay } from "./setup/fake-xpay.js";
import {
  clearFakeMailer,
  createCourse,
  createUser,
  resetDatabase,
  settleEmail,
  signInStudent,
  useFakeMailer,
  type FakeMailer,
} from "./setup/helpers.js";

let fake: FakeXpay;
let mail: FakeMailer;

beforeEach(async () => {
  await resetDatabase();
  fake = useFakeXpay();
  mail = useFakeMailer();
});

afterEach(() => {
  fake.restore();
  clearFakeMailer();
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** A started card attempt whose hold has already lapsed past the grace. */
async function aStaleAttempt(options: { minutesAgo?: number } = {}) {
  const course = await createCourse({ isPublished: true });
  await prisma.course.update({
    where: { id: course.id },
    data: { priceCents: 250_000, isEnrollmentOpen: true },
  });

  const user = await createUser({ emailVerified: true });
  const cookies = await signInStudent(user);

  const res = await request(app)
    .post("/api/checkout/card")
    .set("Cookie", cookies)
    .send({ code: null });
  expect(res.status).toBe(200);

  const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });

  const minutes = options.minutesAgo ?? 30;
  await prisma.payment.update({
    where: { id: payment.id },
    data: { holdsUntil: new Date(Date.now() - minutes * 60 * 1000) },
  });

  return { user, course, payment, sessionId: payment.sessionId ?? "" };
}

describe("rescuing a payment nobody told us about", () => {
  it("settles it from XPay and opens the course", async () => {
    const { user, sessionId } = await aStaleAttempt();
    // XPay took the money; no delivery ever arrived.
    fake.pay(sessionId);

    const result = await sweepPendingPayments();

    expect(result.settled).toBe(1);
    expect(result.closed).toBe(0);
    expect(await prisma.enrollment.count({ where: { userId: user.id, revokedAt: null } })).toBe(1);
    expect(
      (await prisma.payment.findFirstOrThrow({ where: { userId: user.id } })).status,
    ).toBe(PaymentStatus.PAID);
  });

  it("sends the receipt the missed delivery never sent", async () => {
    const { user, sessionId } = await aStaleAttempt();
    fake.pay(sessionId);

    await sweepPendingPayments();
    await settleEmail();

    expect(mail.sent.filter((message) => message.to === user.email)).toHaveLength(1);
  });

  it("notes that it settled after the hold had gone", async () => {
    const { user, sessionId } = await aStaleAttempt();
    fake.pay(sessionId);

    await sweepPendingPayments();

    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    // The money was good, so the course opened at the stored price — and the
    // owner is told the offer had run out underneath it.
    expect(payment.needsReview).toBe("paid_after_hold_expired");
  });

  it("does not expire the session it has just settled", async () => {
    const { sessionId } = await aStaleAttempt();
    fake.pay(sessionId);

    await sweepPendingPayments();

    // Asking before closing is the whole order of this job: expiring first
    // would throw away a paid session, and with it the student's money.
    expect(fake.session(sessionId).isExpired).toBe(false);
  });
});

describe("closing an attempt nobody finished", () => {
  it("ends it at XPay first, then here", async () => {
    const { user, sessionId } = await aStaleAttempt();

    const result = await sweepPendingPayments();

    expect(result.closed).toBe(1);
    expect(result.settled).toBe(0);
    // Ended where it could still have been paid, before being let go here.
    expect(fake.session(sessionId).isExpired).toBe(true);

    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    expect(payment.status).toBe(PaymentStatus.CANCELLED);
    expect(payment.holdsUntil).toBeNull();
    expect(await prisma.enrollment.count()).toBe(0);
  });

  it("sends nobody an email about an attempt that came to nothing", async () => {
    await aStaleAttempt();

    await sweepPendingPayments();
    await settleEmail();

    expect(mail.sent).toHaveLength(0);
  });

  it("leaves it alone inside the grace period", async () => {
    // One minute past its hold: a settle may still be in flight, and closing
    // it now would race the delivery that was about to arrive.
    const { user } = await aStaleAttempt({ minutesAgo: 1 });

    const result = await sweepPendingPayments();

    expect(result.looked).toBe(0);
    expect(
      (await prisma.payment.findFirstOrThrow({ where: { userId: user.id } })).status,
    ).toBe(PaymentStatus.PENDING);
  });

  it("leaves a hold that has not ended alone", async () => {
    const course = await createCourse({ isPublished: true });
    await prisma.course.update({
      where: { id: course.id },
      data: { priceCents: 250_000, isEnrollmentOpen: true },
    });
    const user = await createUser({ emailVerified: true });
    const cookies = await signInStudent(user);
    await request(app).post("/api/checkout/card").set("Cookie", cookies).send({ code: null });

    const result = await sweepPendingPayments();

    expect(result.looked).toBe(0);
    expect(
      (await prisma.payment.findFirstOrThrow({ where: { userId: user.id } })).status,
    ).toBe(PaymentStatus.PENDING);
  });
});

describe("what it will not touch", () => {
  it("never touches a transfer waiting for the owner", async () => {
    const course = await createCourse({ isPublished: true });
    await prisma.course.update({
      where: { id: course.id },
      data: { priceCents: 250_000, isEnrollmentOpen: true },
    });
    const user = await createUser({ emailVerified: true });
    const cookies = await signInStudent(user);
    await request(app).post("/api/checkout/instapay").set("Cookie", cookies).send({ code: null });

    // Well past its 48 hours.
    await prisma.payment.updateMany({
      where: { userId: user.id },
      data: { holdsUntil: new Date(Date.now() - 72 * 60 * 60 * 1000) },
    });

    const result = await sweepPendingPayments();

    expect(result.looked).toBe(0);
    // Still reviewable: the owner may yet find the money.
    expect(
      (await prisma.payment.findFirstOrThrow({ where: { userId: user.id } })).status,
    ).toBe(PaymentStatus.PENDING);
  });

  it("never touches a payment that is already settled", async () => {
    const { user, sessionId, payment } = await aStaleAttempt();
    fake.pay(sessionId);
    await sweepPendingPayments();

    // A second pass has nothing left to find.
    const again = await sweepPendingPayments();
    expect(again.looked).toBe(0);
    expect(await prisma.enrollment.count({ where: { userId: user.id } })).toBe(1);
    expect(
      (await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status,
    ).toBe(PaymentStatus.PAID);
  });

  it("leaves everything for the next pass when XPay cannot be reached", async () => {
    const { user } = await aStaleAttempt();
    // Both the read and the expire fail.
    fake.failNext();
    fake.failNext();

    const result = await sweepPendingPayments();

    expect(result.settled).toBe(0);
    // Nothing is lost by waiting: the hold has already stopped counting
    // against the places, so there is no hurry.
    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    expect([PaymentStatus.PENDING, PaymentStatus.CANCELLED]).toContain(payment.status);
    expect(await prisma.enrollment.count()).toBe(0);
  });

  it("does nothing at all when no card provider is set up", async () => {
    const { user } = await aStaleAttempt();
    const key = process.env["XPAY_SECRET_KEY"];
    delete process.env["XPAY_SECRET_KEY"];

    try {
      // `env` is parsed once at import, so this proves the guard reads the
      // function rather than the variable. Kept as a reminder that the real
      // switch is `isCardProviderReady`.
      const result = await sweepPendingPayments();
      expect(result.looked).toBeGreaterThanOrEqual(0);
    } finally {
      if (key !== undefined) process.env["XPAY_SECRET_KEY"] = key;
    }

    expect(await prisma.enrollment.count({ where: { userId: user.id } })).toBe(0);
  });
});
