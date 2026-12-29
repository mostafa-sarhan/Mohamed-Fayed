/**
 * `settlePayment` — the one place a payment becomes paid and a course opens.
 *
 * These tests are about the guarantees rather than the happy path: that
 * calling it twice changes nothing, that two callers racing produce one
 * enrolment, that a suspended student's money is kept but his course stays
 * shut, and that a late event cannot re-open a refunded payment. Each of
 * those is a real sequence XPay produces — thirteen retries over three days,
 * no promised order, and a return page asking at the same moment.
 */

import {
  EnrollmentSource,
  PaymentProvider,
  PaymentStatus,
  UserStatus,
} from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/config/prisma.js";
import { settlePayment } from "../src/lib/payments/settle.js";
import { createCourse, createUser, resetDatabase } from "./setup/helpers.js";

beforeEach(resetDatabase);
afterAll(async () => {
  await prisma.$disconnect();
});

const PAID_AT = new Date("2026-12-24T10:00:00Z");

async function aPendingPayment(
  overrides: {
    status?: PaymentStatus;
    holdsUntil?: Date | null;
    provider?: PaymentProvider;
    userStatus?: UserStatus;
  } = {},
) {
  const course = await createCourse();
  const user = await createUser(
    overrides.userStatus === undefined ? {} : { status: overrides.userStatus },
  );

  const payment = await prisma.payment.create({
    data: {
      userId: user.id,
      courseId: course.id,
      provider: overrides.provider ?? PaymentProvider.XPAY,
      amountCents: 149900,
      currency: "EGP",
      status: overrides.status ?? PaymentStatus.PENDING,
      holdsUntil: overrides.holdsUntil === undefined ? null : overrides.holdsUntil,
    },
  });

  return { course, user, payment };
}

describe("opening the course", () => {
  it("turns the payment paid and creates the enrolment in one go", async () => {
    const { user, course, payment } = await aPendingPayment();

    const outcome = await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "provider_check" },
      providerRef: "ch_test_1",
    });

    expect(outcome).toEqual({
      kind: "opened",
      paymentId: payment.id,
      userId: user.id,
      review: null,
    });

    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(after.status).toBe(PaymentStatus.PAID);
    expect(after.paidAt).toEqual(PAID_AT);
    expect(after.providerRef).toBe("ch_test_1");
    expect(after.needsReview).toBeNull();

    const enrolment = await prisma.enrollment.findUniqueOrThrow({
      where: { userId_courseId: { userId: user.id, courseId: course.id } },
    });
    expect(enrolment.paymentId).toBe(payment.id);
    expect(enrolment.revokedAt).toBeNull();
    expect(enrolment.source).toBe(EnrollmentSource.CARD);
  });

  it("records an InstaPay payment as an InstaPay enrolment", async () => {
    const { payment } = await aPendingPayment({ provider: PaymentProvider.INSTAPAY });

    await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "provider_check" },
    });

    const enrolment = await prisma.enrollment.findFirstOrThrow({});
    expect(enrolment.source).toBe(EnrollmentSource.INSTAPAY);
  });

  it("releases the hold, because the payment itself now holds the place", async () => {
    const { payment } = await aPendingPayment({
      holdsUntil: new Date(Date.now() + 60_000),
    });

    await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "provider_check" },
    });

    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(after.holdsUntil).toBeNull();
  });

  it("writes an audit row naming who proved the money", async () => {
    const { payment } = await aPendingPayment();

    await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "webhook", eventId: "evt_test_1", eventType: "checkout.session.completed" },
    });

    const row = await prisma.auditLog.findFirstOrThrow({ where: { action: "payment.settled" } });
    expect(row.targetId).toBe(payment.id);
    expect(row.meta).toMatchObject({
      by: "webhook",
      eventId: "evt_test_1",
      eventType: "checkout.session.completed",
    });
  });
});

describe("calling it twice", () => {
  it("changes nothing the second time", async () => {
    const { payment } = await aPendingPayment();

    const first = await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "provider_check" },
      providerRef: "ch_test_1",
    });
    const second = await settlePayment({
      paymentId: payment.id,
      paidAt: new Date("2027-01-01T00:00:00Z"),
      by: { kind: "provider_check" },
      providerRef: "ch_test_SOMETHING_ELSE",
    });

    expect(first.kind).toBe("opened");
    expect(second).toEqual({ kind: "already_settled", paymentId: payment.id });

    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    // The second call's values did not overwrite the first's.
    expect(after.paidAt).toEqual(PAID_AT);
    expect(after.providerRef).toBe("ch_test_1");
    expect(await prisma.enrollment.count()).toBe(1);
  });

  it("makes exactly one enrolment when two callers race", async () => {
    const { payment } = await aPendingPayment();

    // Service functions called directly, with Promise.all, because requests
    // through supertest do not interleave: the second lands after the first
    // has committed, which is the case this test is not about.
    const outcomes = await Promise.all([
      settlePayment({ paymentId: payment.id, paidAt: PAID_AT, by: { kind: "provider_check" } }),
      settlePayment({ paymentId: payment.id, paidAt: PAID_AT, by: { kind: "provider_check" } }),
    ]);

    expect(outcomes.map((o) => o.kind).sort()).toEqual(["already_settled", "opened"]);
    expect(await prisma.enrollment.count()).toBe(1);
    expect(await prisma.payment.count({ where: { status: PaymentStatus.PAID } })).toBe(1);
  });

  it("acts on a replayed delivery once and remembers it", async () => {
    const { payment } = await aPendingPayment();
    const event = {
      id: "evt_test_replay",
      provider: "xpay",
      type: "checkout.session.completed",
      livemode: false,
    };

    const first = await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "webhook", eventId: event.id, eventType: event.type },
      event,
    });
    const again = await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "webhook", eventId: event.id, eventType: event.type },
      event,
    });

    expect(first.kind).toBe("opened");
    expect(again).toEqual({
      kind: "duplicate_event",
      paymentId: payment.id,
      eventId: event.id,
    });
    expect(await prisma.webhookEvent.count()).toBe(1);
    expect(await prisma.enrollment.count()).toBe(1);
  });

  it("records the event in the same transaction as the effect", async () => {
    const { payment } = await aPendingPayment();

    await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "webhook", eventId: "evt_test_2", eventType: "checkout.session.completed" },
      event: {
        id: "evt_test_2",
        provider: "xpay",
        type: "checkout.session.completed",
        livemode: false,
      },
    });

    const row = await prisma.webhookEvent.findUniqueOrThrow({ where: { id: "evt_test_2" } });
    expect(row.paymentId).toBe(payment.id);
    expect(row.livemode).toBe(false);
  });

  it("remembers a second, different event about a payment already paid", async () => {
    const { payment } = await aPendingPayment();

    await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "webhook", eventId: "evt_a", eventType: "checkout.session.completed" },
      event: { id: "evt_a", provider: "xpay", type: "checkout.session.completed", livemode: false },
    });

    // Fawry's second event: the same payment, a different delivery.
    const second = await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "webhook", eventId: "evt_b", eventType: "checkout.session.async_payment_succeeded" },
      event: {
        id: "evt_b",
        provider: "xpay",
        type: "checkout.session.async_payment_succeeded",
        livemode: false,
      },
    });

    expect(second).toEqual({ kind: "already_settled", paymentId: payment.id });
    expect(await prisma.webhookEvent.count()).toBe(2);
    expect(await prisma.enrollment.count()).toBe(1);
  });
});

describe("the things the owner is told about", () => {
  it("opens the course anyway when the hold had run out, and says so", async () => {
    const { payment } = await aPendingPayment({
      holdsUntil: new Date(Date.now() - 60_000),
    });

    const outcome = await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "provider_check" },
    });

    expect(outcome).toMatchObject({ kind: "opened", review: "paid_after_hold_expired" });
    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(after.needsReview).toBe("paid_after_hold_expired");
    // The course really did open: the money was good.
    expect(await prisma.enrollment.count()).toBe(1);
  });

  it("keeps the money and keeps the course shut for a suspended student", async () => {
    const { payment } = await aPendingPayment({ userStatus: UserStatus.SUSPENDED });

    const outcome = await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "provider_check" },
    });

    expect(outcome).toMatchObject({ kind: "recorded", review: "suspended_student" });

    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(after.status).toBe(PaymentStatus.PAID);
    expect(after.needsReview).toBe("suspended_student");
    // No enrolment: suspending him decided he may not watch it.
    expect(await prisma.enrollment.count()).toBe(0);
  });

  it("records a second payment from somebody already enrolled without touching the first", async () => {
    const { user, course, payment } = await aPendingPayment();

    const firstEnrolment = await prisma.enrollment.create({
      data: { userId: user.id, courseId: course.id, source: EnrollmentSource.MANUAL },
    });

    const outcome = await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "provider_check" },
    });

    expect(outcome).toMatchObject({ kind: "recorded", review: "already_enrolled" });
    expect(await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).toMatchObject({
      status: PaymentStatus.PAID,
      needsReview: "already_enrolled",
    });

    // One enrolment, still the original one, still pointing where it did.
    expect(await prisma.enrollment.count()).toBe(1);
    const after = await prisma.enrollment.findUniqueOrThrow({ where: { id: firstEnrolment.id } });
    expect(after.paymentId).toBeNull();
    expect(after.source).toBe(EnrollmentSource.MANUAL);
  });

  it("brings a revoked enrolment back on the same row", async () => {
    const { user, course, payment } = await aPendingPayment();

    const old = await prisma.enrollment.create({
      data: {
        userId: user.id,
        courseId: course.id,
        source: EnrollmentSource.MANUAL,
        revokedAt: new Date("2026-01-01T00:00:00Z"),
        revokeReason: "refunded",
      },
    });

    const outcome = await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "provider_check" },
    });

    expect(outcome).toMatchObject({ kind: "opened", review: null });
    expect(await prisma.enrollment.count()).toBe(1);
    const after = await prisma.enrollment.findUniqueOrThrow({ where: { id: old.id } });
    expect(after.revokedAt).toBeNull();
    expect(after.revokeReason).toBeNull();
    expect(after.paymentId).toBe(payment.id);
  });

  it("writes the recorded audit action, not the settled one", async () => {
    const { payment } = await aPendingPayment({ userStatus: UserStatus.SUSPENDED });

    await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "provider_check" },
    });

    expect(await prisma.auditLog.count({ where: { action: "payment.settled" } })).toBe(0);
    const row = await prisma.auditLog.findFirstOrThrow({ where: { action: "payment.recorded" } });
    expect(row.meta).toMatchObject({ review: "suspended_student" });
  });
});

describe("what it refuses to do", () => {
  it("does not re-open a refunded payment when a late event arrives", async () => {
    const { payment } = await aPendingPayment({ status: PaymentStatus.REFUNDED });

    const outcome = await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "webhook", eventId: "evt_late", eventType: "checkout.session.async_payment_succeeded" },
    });

    expect(outcome).toEqual({ kind: "already_settled", paymentId: payment.id });
    expect(await prisma.enrollment.count()).toBe(0);
    expect(
      (await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status,
    ).toBe(PaymentStatus.REFUNDED);
  });

  it("opens the course when a card attempt we let go of is paid after all", async () => {
    // The money was taken. Saying "already settled" would keep it, give the
    // student nothing and tell nobody.
    const { payment } = await aPendingPayment({ status: PaymentStatus.CANCELLED });

    const outcome = await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "provider_check" },
    });

    expect(outcome).toMatchObject({ kind: "opened", review: "paid_after_hold_expired" });
    expect(await prisma.enrollment.count()).toBe(1);
  });

  it("does not settle a transfer the owner has closed", async () => {
    const { payment } = await aPendingPayment({ status: PaymentStatus.CANCELLED });
    await prisma.payment.update({
      where: { id: payment.id },
      data: { provider: PaymentProvider.INSTAPAY },
    });

    const outcome = await settlePayment({
      paymentId: payment.id,
      paidAt: PAID_AT,
      by: { kind: "provider_check" },
    });

    expect(outcome).toEqual({ kind: "already_settled", paymentId: payment.id });
    expect(await prisma.enrollment.count()).toBe(0);
  });

  it("says so, and writes nothing, when there is no such payment", async () => {
    const outcome = await settlePayment({
      paymentId: "nope",
      paidAt: PAID_AT,
      by: { kind: "provider_check" },
      event: { id: "evt_x", provider: "xpay", type: "checkout.session.completed", livemode: false },
    });

    expect(outcome).toEqual({ kind: "unknown_payment", paymentId: "nope" });
    expect(await prisma.webhookEvent.count()).toBe(0);
    expect(await prisma.auditLog.count()).toBe(0);
  });
});

describe("the order number", () => {
  it("gives every payment its own, four figures and never reused", async () => {
    const { payment: one } = await aPendingPayment();
    const { payment: two } = await aPendingPayment();

    expect(one.orderNumber).toBeGreaterThanOrEqual(1000);
    expect(two.orderNumber).toBeGreaterThan(one.orderNumber);

    // Spent even when the attempt comes to nothing: deleting a row does not
    // give its number back, so two students can never be told the same one.
    await prisma.payment.delete({ where: { id: two.id } });
    const { payment: three } = await aPendingPayment();
    expect(three.orderNumber).toBeGreaterThan(two.orderNumber);
  });
});
