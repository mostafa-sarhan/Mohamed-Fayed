/**
 * Paying by transfer, and the owner's two decisions about it.
 *
 * The flow has no provider in it at all: the student says they sent the
 * money, the owner looks at his bank, and one of **Open course** or **Did not
 * arrive** follows. So the things worth testing are the ones a provider would
 * otherwise have guaranteed — that asking twice makes one request, that the
 * stored price is the price honoured however long the owner takes, and that
 * two tabs pressing together act once.
 */

import { PaymentProvider, PaymentStatus, UserStatus } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  approveTransfer,
  refuseTransfer,
} from "../src/modules/admin/services/overview/payment-review.js";
import {
  adminCookies,
  clearFakeMailer,
  createCourse,
  createUser,
  resetDatabase,
  setUpOwner,
  settleEmail,
  signInStudent,
  useFakeMailer,
  type FakeMailer,
  type OwnerAccount,
} from "./setup/helpers.js";

let mail: FakeMailer;

beforeEach(async () => {
  await resetDatabase();
  /*
   * The limiters live in memory, not in the database, so truncating the
   * tables does not clear them. Without this, the dashboard sign-in in each
   * test counts against `adminLoginPerAccount` — five in fifteen minutes —
   * and the sixth test in the file fails with a refusal that looks exactly
   * like a wrong password.
   */
  await resetRateLimits();
  mail = useFakeMailer();
});

afterEach(clearFakeMailer);

afterAll(async () => {
  await prisma.$disconnect();
});

/** The shapes these routes answer with, so `res.body` is never an `any`. */
type InstapayBody = {
  orderNumber: number;
  amountCents: number;
  currency: string;
  existing: boolean;
};
type OfferBody = { seatsLeft: number | null };
type ReviewBody = { status: string; changed: boolean };
type ErrorBody = { error: { code: string; message: string } };

async function aCourse(overrides: { priceCents?: number; seats?: number | null } = {}) {
  const course = await createCourse({ isPublished: true });
  return prisma.course.update({
    where: { id: course.id },
    data: {
      priceCents: overrides.priceCents ?? 250_000,
      isEnrollmentOpen: true,
      ...(overrides.seats === undefined
        ? {}
        : {
            offerIsOn: true,
            offerSeats: overrides.seats,
            offerPriceCents: 150_000,
            offerStartedAt: new Date(),
          }),
    },
  });
}

async function aStudent(overrides: { status?: UserStatus } = {}) {
  const user = await createUser({
    emailVerified: true,
    ...(overrides.status === undefined ? {} : { status: overrides.status }),
  });
  return { user, cookies: await signInStudent(user) };
}

async function ask(cookies: string, body: Record<string, unknown> = {}) {
  return request(app).post("/api/checkout/instapay").set("Cookie", cookies).send(body);
}

describe("asking to pay by transfer", () => {
  it("makes one pending payment with the server's price and an order number", async () => {
    await aCourse({ priceCents: 250_000 });
    const { user, cookies } = await aStudent();

    const res = await ask(cookies, { code: null, lang: "ar" });

    expect(res.status).toBe(200);
    expect((res.body as InstapayBody).amountCents).toBe(250_000);
    expect((res.body as InstapayBody).orderNumber).toBeGreaterThanOrEqual(1000);
    expect((res.body as InstapayBody).existing).toBe(false);

    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    expect(payment.provider).toBe(PaymentProvider.INSTAPAY);
    expect(payment.status).toBe(PaymentStatus.PENDING);
    expect(payment.amountCents).toBe(250_000);
    // Nothing is open yet.
    expect(await prisma.enrollment.count()).toBe(0);
  });

  it("tells the owner by email, once, with the order number and where to go", async () => {
    await aCourse();
    const { cookies, user } = await aStudent();
    const first = await ask(cookies, { code: null });
    await ask(cookies, { code: null });
    await settleEmail();

    const letters = mail.sent.filter((one) => one.to !== user.email);
    expect(letters).toHaveLength(1);
    expect(letters[0]?.text).toContain(String((first.body as InstapayBody).orderNumber));
    expect(letters[0]?.text).toContain(user.email);
    expect(letters[0]?.text).toContain("/admin/payments?tab=pending");
  });

  it("refuses an amount from the browser", async () => {
    await aCourse();
    const { cookies } = await aStudent();

    for (const body of [{ amountCents: 1 }, { code: null, payCents: 1 }, { code: null, paid: true }]) {
      expect((await ask(cookies, body)).status, JSON.stringify(body)).toBe(422);
    }
    expect(await prisma.payment.count()).toBe(0);
  });

  it("returns the same request while the price holds", async () => {
    await aCourse({ priceCents: 250_000 });
    const { user, cookies } = await aStudent();

    const first = await ask(cookies, { code: null });
    const second = await ask(cookies, { code: null });

    // The same order number: the owner is matching it against a WhatsApp
    // message by hand, and a second number would be a second thing to match.
    expect((second.body as InstapayBody).orderNumber).toBe((first.body as InstapayBody).orderNumber);
    expect((second.body as InstapayBody).existing).toBe(true);
    expect(await prisma.payment.count({ where: { userId: user.id } })).toBe(1);
  });

  it("makes a new request when the price has moved", async () => {
    const course = await aCourse({ priceCents: 250_000 });
    const { user, cookies } = await aStudent();

    const first = await ask(cookies, { code: null });
    await prisma.course.update({ where: { id: course.id }, data: { priceCents: 300_000 } });
    const second = await ask(cookies, { code: null });

    expect((second.body as InstapayBody).orderNumber).not.toBe((first.body as InstapayBody).orderNumber);
    expect((second.body as InstapayBody).amountCents).toBe(300_000);
    expect(await prisma.payment.count({ where: { userId: user.id } })).toBe(2);
  });

  it("lets go of the request the new one stands in for", async () => {
    /*
     * The superseded row used to be left PENDING, which was wrong three ways:
     * it went on holding a launch place and a coupon use for two days, it sat
     * in the owner's queue as a second transfer to approve for one student —
     * at the old price — and the student had two order numbers for one
     * transfer, only one of which the owner was looking for.
     */
    const course = await aCourse({ priceCents: 250_000 });
    const { user, cookies } = await aStudent();

    const first = await ask(cookies, { code: null });
    await prisma.course.update({ where: { id: course.id }, data: { priceCents: 300_000 } });
    await ask(cookies, { code: null });

    const pending = await prisma.payment.findMany({
      where: {
        userId: user.id,
        provider: PaymentProvider.INSTAPAY,
        status: PaymentStatus.PENDING,
      },
      select: { amountCents: true, orderNumber: true },
    });

    // Exactly one transfer waits on the owner, and it is the current price.
    expect(pending).toHaveLength(1);
    expect(pending[0]?.amountCents).toBe(300_000);
    expect(pending[0]?.orderNumber).not.toBe((first.body as InstapayBody).orderNumber);

    // The old row is kept, so the order number the student may already have
    // quoted still resolves to something — it simply holds nothing.
    const old = await prisma.payment.findFirstOrThrow({
      where: { userId: user.id, orderNumber: (first.body as InstapayBody).orderNumber },
      select: { status: true, holdsUntil: true },
    });
    expect(old.status).toBe(PaymentStatus.CANCELLED);
    expect(old.holdsUntil).toBeNull();
  });

  it("gives the launch place back, so one student cannot hold two", async () => {
    const course = await aCourse({ seats: 2 });
    const { cookies } = await aStudent();

    await ask(cookies, { code: null });
    // The owner moves the offer's price, so this student's quote moves with it.
    await prisma.course.update({
      where: { id: course.id },
      data: { offerPriceCents: 160_000 },
    });
    await ask(cookies, { code: null });

    // One student, one place. The second place is still there for somebody
    // else — before this, asking twice took both of them.
    const offer = (await request(app).get("/api/offer")).body as OfferBody;
    expect(offer.seatsLeft).toBe(1);
  });

  it("holds a launch place while the owner has not looked", async () => {
    await aCourse({ seats: 1 });
    const { cookies } = await aStudent();

    expect(((await request(app).get("/api/offer")).body as OfferBody).seatsLeft).toBe(1);
    await ask(cookies, { code: null });
    expect(((await request(app).get("/api/offer")).body as OfferBody).seatsLeft).toBe(0);
  });

  it("keeps no place after 48 hours, but stays reviewable", async () => {
    await aCourse({ seats: 1 });
    const { user, cookies } = await aStudent();
    await ask(cookies, { code: null });

    await prisma.payment.updateMany({
      where: { userId: user.id },
      data: { holdsUntil: new Date(Date.now() - 1000) },
    });

    // The place is back for anybody else…
    expect(((await request(app).get("/api/offer")).body as OfferBody).seatsLeft).toBe(1);
    // …and the transfer is still there to be reviewed.
    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    expect(payment.status).toBe(PaymentStatus.PENDING);
  });

  it("refuses when the owner has switched transfers off", async () => {
    await aCourse();
    await prisma.siteSettings.create({
      data: { brandName: "Mohamed Fayed", isInstapayOn: false },
    });
    const { cookies } = await aStudent();

    expect((await ask(cookies, { code: null })).status).toBe(503);
    expect(await prisma.payment.count()).toBe(0);
  });

  it("refuses a suspended student", async () => {
    await aCourse();
    // Signed in first: a suspended account cannot sign in at all, so the
    // case worth testing is a session that was live when the suspension
    // landed. The service reads the status fresh for exactly this reason.
    const { user, cookies } = await aStudent();
    await prisma.user.update({
      where: { id: user.id },
      data: { status: UserStatus.SUSPENDED },
    });

    expect((await ask(cookies, { code: null })).status).toBe(403);
    expect(await prisma.payment.count()).toBe(0);
  });
});

describe("the owner's two decisions", () => {
  let owner: OwnerAccount;

  beforeEach(async () => {
    owner = await setUpOwner();
  });

  async function aWaitingTransfer(overrides: { priceCents?: number } = {}) {
    await aCourse(overrides);
    const { user, cookies } = await aStudent();
    const res = await ask(cookies, { code: null, lang: "en" });
    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    return { user, cookies, payment, orderNumber: (res.body as InstapayBody).orderNumber };
  }

  it("opens the course through the same settle function", async () => {
    const { user, payment } = await aWaitingTransfer();
    const cookies = await adminCookies(owner);

    const res = await request(app)
      .post(`/api/admin/payments/${payment.id}/approve`)
      .set("Cookie", cookies)
      .send({ reference: "AB 12 CD" });

    expect(res.status).toBe(200);
    expect(res.body as ReviewBody).toEqual({ status: "PAID", changed: true });

    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(after.status).toBe(PaymentStatus.PAID);
    expect(after.paidAt).not.toBeNull();
    expect(after.holdsUntil).toBeNull();
    // Folded the way the existing grant folds it, and namespaced.
    expect(after.providerRef).toBe("instapay:AB12CD");
    expect(after.note).toBe("AB 12 CD");

    expect(await prisma.enrollment.count({ where: { userId: user.id, revokedAt: null } })).toBe(1);
  });

  it("sends the receipt in the student's language, after the transaction", async () => {
    const { user, payment, orderNumber } = await aWaitingTransfer();
    const cookies = await adminCookies(owner);

    await request(app)
      .post(`/api/admin/payments/${payment.id}/approve`)
      .set("Cookie", cookies)
      .send({ reference: null });
    await settleEmail();

    const sent = mail.sent.filter((message) => message.to === user.email);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.html).toContain(String(orderNumber));
  });

  it("acts once when two tabs approve together", async () => {
    const { user, payment } = await aWaitingTransfer();

    const results = await Promise.allSettled([
      approveTransfer(payment.id, null, { actorId: owner.user.id, origin: {} }),
      approveTransfer(payment.id, null, { actorId: owner.user.id, origin: {} }),
    ]);

    const changed = results.filter(
      (r) => r.status === "fulfilled" && r.value.changed,
    );
    // One of them did it; the other found it already done and said so.
    expect(changed).toHaveLength(1);
    expect(await prisma.enrollment.count({ where: { userId: user.id } })).toBe(1);
    expect(await prisma.payment.count({ where: { status: PaymentStatus.PAID } })).toBe(1);
  });

  it("acts once when two tabs refuse together, and emails once", async () => {
    const { user, payment } = await aWaitingTransfer();

    const results = await Promise.all([
      refuseTransfer(payment.id, "Nothing arrived", { actorId: owner.user.id, origin: {} }),
      refuseTransfer(payment.id, "Nothing arrived", { actorId: owner.user.id, origin: {} }),
    ]);
    await settleEmail();

    expect(results.filter((r) => r.changed)).toHaveLength(1);
    expect(mail.sent.filter((message) => message.to === user.email)).toHaveLength(1);
  });

  it("refuses to approve a transfer that was already refused", async () => {
    const { payment } = await aWaitingTransfer();
    const cookies = await adminCookies(owner);

    await request(app)
      .post(`/api/admin/payments/${payment.id}/refuse`)
      .set("Cookie", cookies)
      .send({ reason: "Nothing arrived" });

    const res = await request(app)
      .post(`/api/admin/payments/${payment.id}/approve`)
      .set("Cookie", cookies)
      .send({ reference: null });

    expect(res.status).toBe(409);
    expect((res.body as ErrorBody).error.code).toBe("ALREADY_REVIEWED");
    expect(await prisma.enrollment.count()).toBe(0);
  });

  it("gives the place and the coupon use back when it did not arrive", async () => {
    await aCourse({ seats: 1 });
    const { user, cookies } = await aStudent();
    await ask(cookies, { code: null });
    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });

    expect(((await request(app).get("/api/offer")).body as OfferBody).seatsLeft).toBe(0);

    await request(app)
      .post(`/api/admin/payments/${payment.id}/refuse`)
      .set("Cookie", await adminCookies(owner))
      .send({ reason: "No transfer under that name" });

    expect(((await request(app).get("/api/offer")).body as OfferBody).seatsLeft).toBe(1);
    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(after.status).toBe(PaymentStatus.FAILED);
    expect(after.holdsUntil).toBeNull();
    // Kept, not deleted: the owner has to be able to talk about it.
    expect(after.note).toBe("No transfer under that name");
  });

  it("tells the student why, in their own language", async () => {
    const { user, payment } = await aWaitingTransfer();

    await request(app)
      .post(`/api/admin/payments/${payment.id}/refuse`)
      .set("Cookie", await adminCookies(owner))
      .send({ reason: "No transfer under that name" });
    await settleEmail();

    const sent = mail.sent.filter((message) => message.to === user.email);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.html).toContain("No transfer under that name");
  });

  it("needs a reason to refuse", async () => {
    const { payment } = await aWaitingTransfer();
    const cookies = await adminCookies(owner);

    for (const body of [{}, { reason: "" }, { reason: "  " }, { reason: "no" }]) {
      const res = await request(app)
        .post(`/api/admin/payments/${payment.id}/refuse`)
        .set("Cookie", cookies)
        .send(body);
      expect(res.status, JSON.stringify(body)).toBe(422);
    }

    expect(
      (await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status,
    ).toBe(PaymentStatus.PENDING);
  });

  it("will not let the dashboard change the amount", async () => {
    const { payment } = await aWaitingTransfer({ priceCents: 250_000 });

    const res = await request(app)
      .post(`/api/admin/payments/${payment.id}/approve`)
      .set("Cookie", await adminCookies(owner))
      .send({ reference: "AB12CD", amountCents: 1 });

    expect(res.status).toBe(422);
    expect(
      (await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).amountCents,
    ).toBe(250_000);
  });

  it("honours the stored price even after the offer has filled up", async () => {
    // Priced at the launch offer, with one place.
    await aCourse({ seats: 1 });
    const { user, cookies } = await aStudent();
    await ask(cookies, { code: null });
    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    expect(payment.amountCents).toBe(150_000);

    // The hold lapses and somebody else takes the place.
    await prisma.payment.update({
      where: { id: payment.id },
      data: { holdsUntil: new Date(Date.now() - 1000) },
    });
    const other = await aStudent();
    await ask(other.cookies, { code: null });

    const res = await request(app)
      .post(`/api/admin/payments/${payment.id}/approve`)
      .set("Cookie", await adminCookies(owner))
      .send({ reference: null });

    expect(res.status).toBe(200);
    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    // The price they agreed to, not today's.
    expect(after.amountCents).toBe(150_000);
    expect(after.status).toBe(PaymentStatus.PAID);
    // And the owner is told the offer had run out.
    expect(after.needsReview).toBe("paid_after_hold_expired");
    expect(await prisma.enrollment.count({ where: { userId: user.id, revokedAt: null } })).toBe(1);
  });

  it("refuses a reference another payment already used", async () => {
    const one = await aWaitingTransfer();
    const two = await aStudent();
    await ask(two.cookies, { code: null });
    const second = await prisma.payment.findFirstOrThrow({
      where: { userId: two.user.id },
    });
    const cookies = await adminCookies(owner);

    await request(app)
      .post(`/api/admin/payments/${one.payment.id}/approve`)
      .set("Cookie", cookies)
      .send({ reference: "AB12CD" });

    const res = await request(app)
      .post(`/api/admin/payments/${second.id}/approve`)
      .set("Cookie", cookies)
      // The same transfer, typed differently. Folded, it is the same one.
      .send({ reference: "ab-12-cd" });

    expect(res.status).toBe(409);
    expect((res.body as ErrorBody).error.code).toBe("REFERENCE_USED");
  });

  it("closes a waiting transfer when the owner gives access by hand", async () => {
    const { user, payment } = await aWaitingTransfer();

    await request(app)
      .post(`/api/admin/students/${user.id}/access`)
      .set("Cookie", await adminCookies(owner))
      .send({ method: "FREE", note: "A gift" });

    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    // The decision has been made: nothing is still waiting, and the place
    // and coupon use are not held against somebody who already has it.
    expect(after.status).toBe(PaymentStatus.CANCELLED);
    expect(after.holdsUntil).toBeNull();
    expect(await prisma.enrollment.count({ where: { userId: user.id, revokedAt: null } })).toBe(1);
  });

  it("is not reachable by a student or a visitor", async () => {
    const { payment } = await aWaitingTransfer();
    const student = await aStudent();

    const asStudent = await request(app)
      .post(`/api/admin/payments/${payment.id}/approve`)
      .set("Cookie", student.cookies)
      .send({ reference: null });
    expect(asStudent.status).toBe(404);

    // 401 for a visitor and 404 for a student is this project's guard
    // design, not an inconsistency: a student *is* signed in, so "sign in"
    // would be nonsense, and 403 would confirm /api/admin is a real place.
    const asVisitor = await request(app)
      .post(`/api/admin/payments/${payment.id}/approve`)
      .send({ reference: null });
    expect(asVisitor.status).toBe(401);

    expect(await prisma.enrollment.count()).toBe(0);
  });
});
