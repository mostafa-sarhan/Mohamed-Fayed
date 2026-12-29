/**
 * Paying by card, end to end, with XPay faked.
 *
 * The cases here are the ones the payment brief asks for by name: a browser
 * sending an amount, two students racing for the last place and the last
 * coupon, a price that moved, pressing pay twice, and the webhook and the
 * return page settling together. Every one of them ends the same way if it
 * is refused — no enrolment, and the paid lessons still shut.
 */

import { PaymentProvider, PaymentStatus, UserStatus } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { signBody } from "../src/lib/payments/xpay/signature.js";
import {
  startCardCheckout,
  type CardCheckout,
} from "../src/modules/offer/services/checkout.service.js";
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

/** The shapes these routes answer with, so `res.body` is never an `any`. */
type CardBody = { url: string; orderNumber: number };
type OfferBody = { seatsLeft: number | null; seatsTotal: number | null };
type PaymentStateBody = {
  state: "waiting" | "opened" | "failed" | "expired";
  orderNumber: number;
  amountCents: number;
  currency: string;
  startedAt: string;
};
type ErrorBody = {
  error: {
    code: string;
    message: string;
    quote?: { payCents: number; couponApplied: boolean };
  };
};

const SECRET = process.env["XPAY_WEBHOOK_SECRET"] ?? "whsec_missing";

async function aCourse(overrides: { priceCents?: number; seats?: number | null } = {}) {
  const course = await createCourse({ isPublished: true });
  return prisma.course.update({
    where: { id: course.id },
    data: {
      priceCents: overrides.priceCents ?? 250_000,
      isEnrollmentOpen: true,
      ...(overrides.seats === undefined
        ? {}
        : { offerIsOn: true, offerSeats: overrides.seats, offerPriceCents: 150_000, offerStartedAt: new Date() }),
    },
  });
}

async function aStudent(overrides: { verified?: boolean; status?: UserStatus } = {}) {
  const user = await createUser({
    emailVerified: overrides.verified !== false,
    ...(overrides.status === undefined ? {} : { status: overrides.status }),
  });
  return { user, cookies: await signInStudent(user) };
}

/** A coupon. Needs an author, so one is made for it. */
async function aCoupon(data: {
  code: string;
  percentOff: number;
  maxUses?: number | null;
  isActive?: boolean;
}) {
  const author = await createUser({ email: `author-${data.code.toLowerCase()}@example.com` });
  return prisma.coupon.create({
    data: {
      code: data.code,
      percentOff: data.percentOff,
      isActive: data.isActive ?? true,
      createdById: author.id,
      ...(data.maxUses === undefined || data.maxUses === null ? {} : { maxUses: data.maxUses }),
    },
  });
}

/**
 * A delivery, signed the way XPay signs one.
 *
 * `.send(raw.toString())` and not `.send(raw)`: superagent turns a Buffer
 * into `{"type":"Buffer","data":[…]}` when the content type is JSON, which
 * changes the bytes the signature was computed over and makes every delivery
 * fail for the wrong reason. The string arrives byte for byte.
 */
function delivery(body: unknown, options: { secret?: string; atMs?: number } = {}) {
  const raw = Buffer.from(JSON.stringify(body));
  return request(app)
    .post("/api/webhooks/xpay")
    .set("XPay-Signature", signBody(raw, options.secret ?? SECRET, options.atMs ?? Date.now()))
    .set("Content-Type", "application/json")
    .send(raw.toString("utf8"));
}

function paidEvent(
  session: { id: string; amountTotal: number | null; currency: string | null; metadata: unknown },
  overrides: Record<string, unknown> = {},
) {
  return {
    id: `evt_test_${Math.random().toString(36).slice(2, 10)}`,
    object: "event",
    type: "checkout.session.completed",
    livemode: false,
    created: new Date().toISOString(),
    data: {
      object: {
        id: session.id,
        object: "checkout.session",
        status: "complete",
        paymentStatus: "paid",
        isExpired: false,
        amountTotal: session.amountTotal,
        currency: session.currency,
        metadata: session.metadata,
        paymentIntentId: `pi_test_${session.id.slice(-4)}`,
        ...overrides,
      },
    },
  };
}

/** Nothing was sold: no enrolment, and the paid lessons are still shut. */
async function nothingWasSold(userId: string) {
  expect(await prisma.enrollment.count({ where: { userId, revokedAt: null } })).toBe(0);
  const paid = await prisma.payment.count({ where: { userId, status: PaymentStatus.PAID } });
  expect(paid).toBe(0);
}

describe("what the route will not accept", () => {
  it("refuses a browser that sends an amount", async () => {
    await aCourse();
    const { user, cookies } = await aStudent();

    for (const body of [
      { payCents: 100 },
      { code: null, payCents: 100 },
      { code: null, amountCents: 1 },
      { code: null, amount: 1 },
      { code: null, priceCents: 1 },
      { code: null, status: "paid" },
      { code: null, paid: true },
    ]) {
      const res = await request(app).post("/api/checkout/card").set("Cookie", cookies).send(body);
      // 422 is this project's answer to a schema refusal; see middlewares/validate.ts.
      expect(res.status, JSON.stringify(body)).toBe(422);
    }

    expect(fake.requests).toHaveLength(0);
    await nothingWasSold(user.id);
  });

  it("charges the server's price, not anything the browser hoped for", async () => {
    await aCourse({ priceCents: 250_000 });
    const { cookies } = await aStudent();

    const res = await request(app)
      .post("/api/checkout/card")
      .set("Cookie", cookies)
      .send({ code: null, lang: "en" });

    expect(res.status).toBe(200);
    expect(fake.requests[0]?.amountCents).toBe(250_000);
  });

  it("does not wait for the confirmation email", async () => {
    await aCourse();
    const { user, cookies } = await aStudent({ verified: false });

    const res = await request(app).post("/api/checkout/card").set("Cookie", cookies).send({});

    expect(res.status).toBe(200);
    // Started, and only that: the address is not proof of payment either.
    await nothingWasSold(user.id);
  });

  it("refuses a suspended student", async () => {
    await aCourse();
    const { user, cookies } = await aStudent();
    await prisma.user.update({
      where: { id: user.id },
      data: { status: UserStatus.SUSPENDED },
    });

    const res = await request(app).post("/api/checkout/card").set("Cookie", cookies).send({});
    expect(res.status).toBe(403);
    expect(fake.requests).toHaveLength(0);
    await nothingWasSold(user.id);
  });

  it("refuses when enrolment is closed", async () => {
    const course = await aCourse();
    await prisma.course.update({ where: { id: course.id }, data: { isEnrollmentOpen: false } });
    const { user, cookies } = await aStudent();

    const res = await request(app).post("/api/checkout/card").set("Cookie", cookies).send({});
    expect(res.status).toBe(409);
    await nothingWasSold(user.id);
  });

  it("refuses when the owner has not set a price", async () => {
    const course = await createCourse({ isPublished: true });
    await prisma.course.update({
      where: { id: course.id },
      data: { priceCents: 0, isEnrollmentOpen: true },
    });
    const { user, cookies } = await aStudent();

    const res = await request(app).post("/api/checkout/card").set("Cookie", cookies).send({});
    expect(res.status).toBe(409);
    expect((res.body as ErrorBody).error.code).toBe("NO_PRICE");
    expect(fake.requests).toHaveLength(0);
    await nothingWasSold(user.id);
  });

  it("refuses when the owner has switched cards off", async () => {
    await aCourse();
    await prisma.siteSettings.create({
      data: { brandName: "Mohamed Fayed", isCardPaymentOn: false },
    });
    const { user, cookies } = await aStudent();

    const res = await request(app).post("/api/checkout/card").set("Cookie", cookies).send({});
    expect(res.status).toBe(503);
    expect(fake.requests).toHaveLength(0);
    await nothingWasSold(user.id);
  });

  it("refuses somebody who already has the course", async () => {
    const course = await aCourse();
    const { user, cookies } = await aStudent();
    await prisma.enrollment.create({
      data: { userId: user.id, courseId: course.id, source: "MANUAL" },
    });

    const res = await request(app).post("/api/checkout/card").set("Cookie", cookies).send({});
    expect(res.status).toBe(409);
    expect((res.body as ErrorBody).error.code).toBe("ALREADY_ENROLLED");
    expect(fake.requests).toHaveLength(0);
  });

  it("refuses a signed-out visitor", async () => {
    await aCourse();
    const res = await request(app).post("/api/checkout/card").send({ code: null });
    expect(res.status).toBe(401);
    expect(fake.requests).toHaveLength(0);
  });
});

describe("starting an attempt", () => {
  it("sends the student to XPay, on XPay's own host over https", async () => {
    await aCourse();
    const { cookies } = await aStudent();

    const res = await request(app)
      .post("/api/checkout/card")
      .set("Cookie", cookies)
      .send({ code: null, lang: "ar" });

    expect(res.status).toBe(200);
    expect((res.body as CardBody).url).toMatch(/^https:\/\/checkout\.xpay\.app\//u);
    expect((res.body as CardBody).orderNumber).toBeGreaterThanOrEqual(1000);
  });

  it("makes a pending payment that holds a place, and opens nothing", async () => {
    await aCourse();
    const { user, cookies } = await aStudent();

    await request(app).post("/api/checkout/card").set("Cookie", cookies).send({ code: null });

    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    expect(payment.status).toBe(PaymentStatus.PENDING);
    expect(payment.provider).toBe(PaymentProvider.XPAY);
    expect(payment.holdsUntil).not.toBeNull();
    expect(payment.sessionId).toMatch(/^cs_test_/u);
    await nothingWasSold(user.id);
  });

  it("tells XPay our payment id and an idempotency key", async () => {
    await aCourse();
    const { user, cookies } = await aStudent();

    await request(app).post("/api/checkout/card").set("Cookie", cookies).send({ code: null });

    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    expect(fake.requests[0]?.paymentId).toBe(payment.id);
    expect(fake.idempotencyKeys[0]).toBe(`payment_${payment.id}`);
    expect(fake.requests[0]?.returnUrl).toContain("{CHECKOUT_SESSION_ID}");
  });

  it("asks for XPay's page in the student's language", async () => {
    await aCourse();
    const { cookies } = await aStudent();

    await request(app)
      .post("/api/checkout/card")
      .set("Cookie", cookies)
      .send({ code: null, lang: "en" });

    expect(fake.requests[0]?.locale).toBe("en");
    expect(fake.requests[0]?.returnUrl).toContain("/en/payment/");
  });

  it("gives the same session back when pay is pressed twice", async () => {
    await aCourse();
    const { user, cookies } = await aStudent();

    const first = await request(app)
      .post("/api/checkout/card")
      .set("Cookie", cookies)
      .send({ code: null });
    const second = await request(app)
      .post("/api/checkout/card")
      .set("Cookie", cookies)
      .send({ code: null });

    expect(second.status).toBe(200);
    expect((second.body as CardBody).url).toBe((first.body as CardBody).url);
    expect((second.body as CardBody).orderNumber).toBe((first.body as CardBody).orderNumber);

    // One attempt, one hold, one place taken — not two.
    expect(await prisma.payment.count({ where: { userId: user.id } })).toBe(1);
  });

  it("expires the old session at XPay when the price has moved under it", async () => {
    const course = await aCourse({ priceCents: 250_000 });
    const { user, cookies } = await aStudent();

    const first = await request(app)
      .post("/api/checkout/card")
      .set("Cookie", cookies)
      .send({ code: null });
    const firstSession = fake.sessions[0]!.id;

    await prisma.course.update({ where: { id: course.id }, data: { priceCents: 300_000 } });

    const second = await request(app)
      .post("/api/checkout/card")
      .set("Cookie", cookies)
      .send({ code: null });

    expect(second.status).toBe(200);
    expect((second.body as CardBody).url).not.toBe((first.body as CardBody).url);
    // Expired *at XPay*, so the abandoned one cannot still be paid.
    expect(fake.session(firstSession).isExpired).toBe(true);

    const old = await prisma.payment.findFirstOrThrow({ where: { sessionId: firstSession } });
    expect(old.status).toBe(PaymentStatus.CANCELLED);
    expect(old.holdsUntil).toBeNull();

    // And the new one is for the new price.
    expect(fake.requests[1]?.amountCents).toBe(300_000);
    await nothingWasSold(user.id);
  });

  it("releases the hold when XPay cannot be reached", async () => {
    await aCourse();
    const { user, cookies } = await aStudent();
    fake.failNext();

    const res = await request(app).post("/api/checkout/card").set("Cookie", cookies).send({});
    expect(res.status).toBe(502);

    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    expect(payment.status).toBe(PaymentStatus.FAILED);
    // The place went back: there is no session to pay.
    expect(payment.holdsUntil).toBeNull();
    await nothingWasSold(user.id);
  });
});

describe("coming back to an attempt already made", () => {
  const press = (cookies: string, code: string | null = null) =>
    request(app).post("/api/checkout/card").set("Cookie", cookies).send({ code });

  it("puts the student's own email in XPay's box", async () => {
    await aCourse();
    const { user, cookies } = await aStudent();
    await press(cookies);
    expect(fake.requests[0]?.email).toBe(user.email);
  });

  it("settles one that was paid, instead of selling the course twice", async () => {
    // The delivery is late, and he presses pay again rather than waiting.
    await aCourse();
    const { user, cookies } = await aStudent();
    await press(cookies);
    fake.pay(fake.sessions[0]!.id);

    const again = await press(cookies);
    expect(again.status).toBe(409);
    expect((again.body as ErrorBody).error.code).toBe("ALREADY_ENROLLED");
    expect(await prisma.enrollment.count({ where: { userId: user.id } })).toBe(1);
    expect(fake.sessions).toHaveLength(1);
  });

  it("does not offer a second way to pay while a Fawry code is waiting", async () => {
    await aCourse();
    const { user, cookies } = await aStudent();
    await press(cookies);
    fake.takeFawryCode(fake.sessions[0]!.id);
    // An hour later: the place has lapsed and the code has not.
    await prisma.payment.updateMany({ data: { holdsUntil: new Date(Date.now() - 1000) } });

    const again = await press(cookies);
    expect(again.status).toBe(409);
    expect((again.body as ErrorBody).error.code).toBe("PAYMENT_WAITING");
    expect(fake.sessions).toHaveLength(1);
    // And the code still opens the course when it is paid.
    expect(await prisma.payment.count({ where: { status: PaymentStatus.PENDING } })).toBe(1);
    await nothingWasSold(user.id);
  });

  it("starts nothing new when XPay cannot say what became of the last one", async () => {
    await aCourse();
    const { cookies } = await aStudent();
    await press(cookies);
    fake.failNext();
    expect((await press(cookies)).status).toBe(502);
    expect(await prisma.payment.count()).toBe(1);
  });

  it("closes a transfer he asked about once the card has gone through", async () => {
    await aCourse();
    const { user, cookies } = await aStudent();
    await request(app).post("/api/checkout/instapay").set("Cookie", cookies).send({ code: null });
    expect((await press(cookies)).status).toBe(200);
    const { id } = fake.sessions[0]!;
    fake.pay(id);
    await request(app).get(`/api/checkout/payment/${id}`).set("Cookie", cookies).expect(200);

    expect(await prisma.enrollment.count({ where: { userId: user.id } })).toBe(1);
    // Nothing left in the owner's list to approve by mistake.
    expect(await prisma.payment.count({ where: { status: PaymentStatus.PENDING } })).toBe(0);
  });

  it("makes one attempt of three presses in the same moment", async () => {
    /*
     * Two guards can catch the second press, and which one does is a matter
     * of timing.
     *
     * If it reaches `holdAndCreate` while the first is still inside it, the
     * twin check under the course lock refuses it. If the first has already
     * stored its session id by then, `standingAttempt` finds that session
     * and hands the same page back — a success, and the same success the
     * sequential case gets above ("gives the same session back when pay is
     * pressed twice").
     *
     * Both are correct and both are already tested on their own, so counting
     * the successes here only recorded which one happened to win the race.
     * Under load the second guard won often enough to fail this file about
     * one run in three. What must be true either way is below: XPay is asked
     * for exactly one session, one row holds a place, and every student who
     * got an answer was sent to the same page. Those are the things that
     * would let somebody pay twice, and none of them is timing-dependent.
     */
    await aCourse();
    const { user } = await aStudent();
    const buyer = { id: user.id, email: user.email, status: user.status };
    const results = await Promise.allSettled([
      startCardCheckout(buyer, null, "ar", {}),
      startCardCheckout(buyer, null, "ar", {}),
      startCardCheckout(buyer, null, "ar", {}),
    ]);

    const succeeded = results.filter(
      (r): r is PromiseFulfilledResult<CardCheckout> => r.status === "fulfilled",
    );
    expect(succeeded.length).toBeGreaterThanOrEqual(1);

    // One session at XPay, however many presses arrived.
    expect(fake.sessions).toHaveLength(1);
    // One place held, and one order number for the student to quote.
    expect(await prisma.payment.count({ where: { userId: user.id } })).toBe(1);
    expect(
      await prisma.payment.count({
        where: { userId: user.id, status: PaymentStatus.PENDING },
      }),
    ).toBe(1);
    // Nobody was sent anywhere but to that one page.
    expect(new Set(succeeded.map((r) => r.value.url)).size).toBe(1);
    expect(new Set(succeeded.map((r) => r.value.orderNumber)).size).toBe(1);
    // And nothing is open: a press is not a payment.
    await nothingWasSold(user.id);
  });
});

describe("the last place and the last coupon", () => {
  it("goes on selling at the full price when the launch places have gone", async () => {
    await aCourse({ priceCents: 250_000, seats: 1 });
    const first = await aStudent();
    await request(app).post("/api/checkout/card").set("Cookie", first.cookies).send({ code: null });

    const next = await aStudent();
    const res = await request(app)
      .post("/api/checkout/card")
      .set("Cookie", next.cookies)
      .send({ code: null });
    expect(res.status).toBe(200);
    expect(fake.requests.map((sent) => sent.amountCents)).toEqual([150_000, 250_000]);
  });

  it("does not count somebody's own place, or his own code, against him", async () => {
    await aCourse({ priceCents: 250_000, seats: 1 });
    await aCoupon({ code: "ONCE", percentOff: 10, maxUses: 1 });
    const { cookies } = await aStudent();
    const press = () =>
      request(app).post("/api/checkout/card").set("Cookie", cookies).send({ code: "ONCE" });

    const first = await press();
    const quote = await request(app)
      .post("/api/checkout/quote")
      .set("Cookie", cookies)
      .send({ code: "ONCE" });
    expect(quote.body).toMatchObject({ payCents: 135_000, couponApplied: true });

    const second = await press();
    expect(second.status).toBe(200);
    expect((second.body as CardBody).url).toBe((first.body as CardBody).url);
  });

  it("lets only one of two students racing take the last place", async () => {
    await aCourse({ seats: 1 });
    const one = await aStudent();
    const two = await aStudent();

    // Called directly and together: requests through supertest do not
    // interleave, so going through HTTP would test the wrong thing.
    const results = await Promise.allSettled([
      startCardCheckout(
        { id: one.user.id, email: one.user.email, status: one.user.status },
        null,
        "ar",
        {},
      ),
      startCardCheckout(
        { id: two.user.id, email: two.user.email, status: two.user.status },
        null,
        "ar",
        {},
      ),
    ]);

    const ok = results.filter((r) => r.status === "fulfilled");
    const refused = results.filter((r) => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(refused).toHaveLength(1);

    const held = await prisma.payment.count({
      where: { status: PaymentStatus.PENDING, holdsUntil: { gt: new Date() } },
    });
    expect(held).toBe(1);
  });

  it("counts a held place against the places left", async () => {
    await aCourse({ seats: 2 });
    const { cookies } = await aStudent();

    const before = await request(app).get("/api/offer");
    expect((before.body as OfferBody).seatsLeft).toBe(2);

    await request(app).post("/api/checkout/card").set("Cookie", cookies).send({ code: null });

    const after = await request(app).get("/api/offer");
    // The page, the dashboard and the checkout all read this one number.
    expect((after.body as OfferBody).seatsLeft).toBe(1);
  });

  it("gives the place back when the hold runs out, with nothing having to run", async () => {
    await aCourse({ seats: 1 });
    const { user, cookies } = await aStudent();

    await request(app).post("/api/checkout/card").set("Cookie", cookies).send({ code: null });
    expect(((await request(app).get("/api/offer")).body as OfferBody).seatsLeft).toBe(0);

    // Time passes. No sweep, no job: the count simply stops counting it.
    await prisma.payment.updateMany({
      where: { userId: user.id },
      data: { holdsUntil: new Date(Date.now() - 1000) },
    });

    expect(((await request(app).get("/api/offer")).body as OfferBody).seatsLeft).toBe(1);
  });

  it("lets only one of two students racing take the last coupon use", async () => {
    await aCourse();
    const coupon = await aCoupon({ code: "LAST1", percentOff: 50, maxUses: 1 });
    const one = await aStudent();
    const two = await aStudent();

    const results = await Promise.allSettled([
      startCardCheckout(
        { id: one.user.id, email: one.user.email, status: one.user.status },
        "LAST1",
        "ar",
        {},
      ),
      startCardCheckout(
        { id: two.user.id, email: two.user.email, status: two.user.status },
        "LAST1",
        "ar",
        {},
      ),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(
      await prisma.payment.count({ where: { couponId: coupon.id } }),
    ).toBe(1);
  });

  it("tells the student the new price when their code has stopped working", async () => {
    await aCourse({ priceCents: 250_000 });
    await aCoupon({ code: "GONE", percentOff: 50, maxUses: 1, isActive: false });
    const { user, cookies } = await aStudent();

    const res = await request(app)
      .post("/api/checkout/card")
      .set("Cookie", cookies)
      .send({ code: "GONE" });

    expect(res.status).toBe(409);
    expect((res.body as ErrorBody).error.code).toBe("COUPON_NO_LONGER_VALID");
    // The new price, so the page can show it and the student can agree.
    expect((res.body as ErrorBody).error.quote?.payCents).toBe(250_000);
    expect((res.body as ErrorBody).error.quote?.couponApplied).toBe(false);
    // And nothing was created: the student agrees first.
    expect(await prisma.payment.count()).toBe(0);
    expect(fake.requests).toHaveLength(0);
    await nothingWasSold(user.id);
  });
});

describe("the webhook settling a payment", () => {
  async function anAttempt() {
    await aCourse({ priceCents: 250_000 });
    const { user, cookies } = await aStudent();
    await request(app).post("/api/checkout/card").set("Cookie", cookies).send({ code: null });
    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    const session = fake.session(payment.sessionId!);
    return { user, cookies, payment, session };
  }

  it("opens the course for a genuine paid delivery", async () => {
    const { user, session } = await anAttempt();
    fake.pay(session.id);

    const res = await delivery(paidEvent(fake.session(session.id)));
    expect(res.status).toBe(200);

    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    expect(payment.status).toBe(PaymentStatus.PAID);
    expect(await prisma.enrollment.count({ where: { userId: user.id, revokedAt: null } })).toBe(1);
  });

  it("sends the receipt afterwards, in the student's language", async () => {
    await aCourse({ priceCents: 250_000 });
    const { user, cookies } = await aStudent();
    await request(app)
      .post("/api/checkout/card")
      .set("Cookie", cookies)
      .send({ code: null, lang: "en" });
    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    fake.pay(payment.sessionId!);

    await delivery(paidEvent(fake.session(payment.sessionId!)));
    await settleEmail();

    const sent = mail.sent.filter((message) => message.to === user.email);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.html).toContain(String(payment.orderNumber));
  });

  it("refuses a forged, missing, old or altered signature, and stores nothing", async () => {
    const { user, session } = await anAttempt();
    fake.pay(session.id);
    const event = paidEvent(fake.session(session.id));
    const raw = Buffer.from(JSON.stringify(event));

    const forged = await request(app)
      .post("/api/webhooks/xpay")
      .set("XPay-Signature", signBody(raw, "whsec_not_ours"))
      .set("Content-Type", "application/json")
      .send(raw.toString("utf8"));
    expect(forged.status).toBe(400);

    const missing = await request(app)
      .post("/api/webhooks/xpay")
      .set("Content-Type", "application/json")
      .send(raw.toString("utf8"));
    expect(missing.status).toBe(400);

    const old = await delivery(event, { atMs: Date.now() - 10 * 60 * 1000 });
    expect(old.status).toBe(400);

    const altered = await request(app)
      .post("/api/webhooks/xpay")
      .set("XPay-Signature", signBody(raw, SECRET))
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ ...event, type: "charge.refunded" }));
    expect(altered.status).toBe(400);

    expect(await prisma.webhookEvent.count()).toBe(0);
    await nothingWasSold(user.id);
  });

  it("acts once on the same event delivered ten times at once", async () => {
    const { user, session } = await anAttempt();
    fake.pay(session.id);
    const event = paidEvent(fake.session(session.id));

    const answers = await Promise.all(Array.from({ length: 10 }, () => delivery(event)));

    expect(answers.every((res) => res.status === 200)).toBe(true);
    expect(await prisma.webhookEvent.count()).toBe(1);
    expect(await prisma.enrollment.count({ where: { userId: user.id } })).toBe(1);
    expect(await prisma.payment.count({ where: { status: PaymentStatus.PAID } })).toBe(1);
  });

  it("refuses an event whose metadata names another student's payment", async () => {
    const { session } = await anAttempt();
    const other = await aStudent();
    const otherPayment = await prisma.payment.create({
      data: {
        userId: other.user.id,
        courseId: (await prisma.course.findFirstOrThrow()).id,
        provider: PaymentProvider.XPAY,
        amountCents: 250_000,
        currency: "EGP",
        status: PaymentStatus.PENDING,
      },
    });
    fake.pay(session.id);

    const res = await delivery(
      paidEvent({ ...fake.session(session.id), metadata: { paymentId: otherPayment.id } }),
    );

    expect(res.status).toBe(200);
    // Neither was settled: the session and the metadata have to agree.
    expect(await prisma.payment.count({ where: { status: PaymentStatus.PAID } })).toBe(0);
    await nothingWasSold(other.user.id);
  });

  it("never opens the course when the amount differs, and tells the owner", async () => {
    const { user, session } = await anAttempt();
    fake.pay(session.id);

    const res = await delivery(paidEvent({ ...fake.session(session.id), amountTotal: 100 }));
    expect(res.status).toBe(200);

    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    expect(payment.status).toBe(PaymentStatus.PENDING);
    expect(payment.needsReview).toBe("amount_mismatch");
    await nothingWasSold(user.id);
  });

  it("never opens the course when the currency differs", async () => {
    const { user, session } = await anAttempt();
    fake.pay(session.id);

    const res = await delivery(paidEvent({ ...fake.session(session.id), currency: "USD" }));
    expect(res.status).toBe(200);
    await nothingWasSold(user.id);
  });

  it("ignores a live event on a test server", async () => {
    const { user, session } = await anAttempt();
    fake.pay(session.id);

    const res = await delivery({ ...paidEvent(fake.session(session.id)), livemode: true });
    expect(res.status).toBe(200);
    await nothingWasSold(user.id);
  });

  it("ignores an event about a session we never made", async () => {
    await aCourse();
    const res = await delivery(
      paidEvent({
        id: "cs_test_nobody",
        amountTotal: 250_000,
        currency: "EGP",
        metadata: { paymentId: "nope" },
      }),
    );
    expect(res.status).toBe(200);
    expect(await prisma.payment.count()).toBe(0);
  });

  it("answers 200 and does nothing for an event type we do not use", async () => {
    const { session } = await anAttempt();
    const res = await delivery({
      ...paidEvent(fake.session(session.id)),
      type: "customer.created",
    });
    expect(res.status).toBe(200);
    expect(await prisma.webhookEvent.count()).toBe(0);
  });

  it("waits for the second event when the first is complete but unpaid", async () => {
    const { user, session } = await anAttempt();

    // Fawry: complete, unpaid, then paid on a later event.
    const first = await delivery(
      paidEvent({ ...fake.session(session.id) }, { paymentStatus: "unpaid" }),
    );
    expect(first.status).toBe(200);
    await nothingWasSold(user.id);

    fake.pay(session.id);
    const second = await delivery({
      ...paidEvent(fake.session(session.id)),
      type: "checkout.session.async_payment_succeeded",
    });
    expect(second.status).toBe(200);
    expect(await prisma.enrollment.count({ where: { userId: user.id, revokedAt: null } })).toBe(1);
  });

  it("never lets a late failure or expiry undo a paid payment", async () => {
    const { user, session } = await anAttempt();
    fake.pay(session.id);
    await delivery(paidEvent(fake.session(session.id)));

    for (const type of ["checkout.session.async_payment_failed", "checkout.session.expired"]) {
      const res = await delivery({ ...paidEvent(fake.session(session.id)), type });
      expect(res.status).toBe(200);
    }

    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    expect(payment.status).toBe(PaymentStatus.PAID);
    expect(await prisma.enrollment.count({ where: { userId: user.id, revokedAt: null } })).toBe(1);
  });

  it("releases the place on a failure, and the student is sold nothing", async () => {
    const { user, session } = await anAttempt();

    const res = await delivery({
      ...paidEvent(fake.session(session.id)),
      type: "checkout.session.async_payment_failed",
    });
    expect(res.status).toBe(200);

    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    expect(payment.status).toBe(PaymentStatus.FAILED);
    expect(payment.holdsUntil).toBeNull();
    await nothingWasSold(user.id);
  });
});

describe("the return page", () => {
  async function anAttempt(lang: "ar" | "en" = "ar") {
    await aCourse({ priceCents: 250_000 });
    const { user, cookies } = await aStudent();
    await request(app).post("/api/checkout/card").set("Cookie", cookies).send({ code: null, lang });
    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    return { user, cookies, payment };
  }

  it("says waiting while nothing has been proved", async () => {
    const { cookies, payment } = await anAttempt();

    const res = await request(app)
      .get(`/api/checkout/payment/${payment.sessionId!}`)
      .set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect((res.body as PaymentStateBody).state).toBe("waiting");
    expect((res.body as PaymentStateBody).orderNumber).toBe(payment.orderNumber);
  });

  it("settles from XPay itself when the webhook never came", async () => {
    const { user, cookies, payment } = await anAttempt();
    fake.pay(payment.sessionId!);

    // No delivery at all — only the student coming back to the page.
    const res = await request(app)
      .get(`/api/checkout/payment/${payment.sessionId!}`)
      .set("Cookie", cookies);

    expect((res.body as PaymentStateBody).state).toBe("opened");
    expect(await prisma.enrollment.count({ where: { userId: user.id, revokedAt: null } })).toBe(1);
  });

  it("sends one receipt, whichever of the two settles it", async () => {
    const { user, cookies, payment } = await anAttempt();
    fake.pay(payment.sessionId!);

    // The page first, which is what usually happens, and then the delivery.
    await request(app).get(`/api/checkout/payment/${payment.sessionId!}`).set("Cookie", cookies);
    await delivery(paidEvent(fake.session(payment.sessionId!)));
    await request(app).get(`/api/checkout/payment/${payment.sessionId!}`).set("Cookie", cookies);
    await settleEmail();

    expect(mail.sent.filter((message) => message.to === user.email)).toHaveLength(1);
  });

  it("settles once when the webhook and the page arrive together", async () => {
    const { user, cookies, payment } = await anAttempt();
    fake.pay(payment.sessionId!);

    const [hook, page] = await Promise.all([
      delivery(paidEvent(fake.session(payment.sessionId!))),
      request(app).get(`/api/checkout/payment/${payment.sessionId!}`).set("Cookie", cookies),
    ]);

    expect(hook.status).toBe(200);
    expect(page.status).toBe(200);
    expect(await prisma.enrollment.count({ where: { userId: user.id } })).toBe(1);
    expect(await prisma.payment.count({ where: { status: PaymentStatus.PAID } })).toBe(1);
  });

  it("shows a student nothing about anybody else's payment", async () => {
    const { payment } = await anAttempt();
    const other = await aStudent();

    const res = await request(app)
      .get(`/api/checkout/payment/${payment.sessionId!}`)
      .set("Cookie", other.cookies);

    expect(res.status).toBe(404);
    // The same answer as for a session that never existed, so nothing is
    // learned by asking.
    const nothing = await request(app)
      .get("/api/checkout/payment/cs_test_nobody")
      .set("Cookie", other.cookies);
    expect(nothing.status).toBe(404);
    expect(nothing.body).toEqual(res.body);
  });

  it("never tells the page a provider reference or a session id", async () => {
    const { cookies, payment } = await anAttempt();

    const res = await request(app)
      .get(`/api/checkout/payment/${payment.sessionId!}`)
      .set("Cookie", cookies);

    const text = JSON.stringify(res.body);
    expect(text).not.toContain("cs_test");
    expect(text).not.toContain("pi_test");
    expect(text).not.toContain("sk_test");
  });

  it("says expired once XPay says the session is over", async () => {
    const { cookies, payment } = await anAttempt();
    fake.expire(payment.sessionId!);

    const res = await request(app)
      .get(`/api/checkout/payment/${payment.sessionId!}`)
      .set("Cookie", cookies);

    expect((res.body as PaymentStateBody).state).toBe("expired");
    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(after.holdsUntil).toBeNull();
  });
});

describe("refunds, made in XPay's dashboard", () => {
  async function aPaidStudent() {
    await aCourse({ priceCents: 250_000 });
    const { user, cookies } = await aStudent();
    await request(app).post("/api/checkout/card").set("Cookie", cookies).send({ code: null });
    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    fake.pay(payment.sessionId!);
    await delivery(paidEvent(fake.session(payment.sessionId!)));
    return {
      user,
      payment: await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } }),
    };
  }

  function refundEvent(providerRef: string, amountRefunded: number, amount: number) {
    return {
      id: `evt_test_${Math.random().toString(36).slice(2, 10)}`,
      object: "event",
      type: "charge.refunded",
      livemode: false,
      data: {
        object: {
          id: "ch_test_1",
          object: "charge",
          amount,
          amountRefunded,
          paymentIntentId: providerRef,
        },
      },
    };
  }

  it("takes the access away on a full refund, and gives the place back", async () => {
    const { user, payment } = await aPaidStudent();
    expect(payment.providerRef).not.toBeNull();

    const res = await delivery(refundEvent(payment.providerRef!, 250_000, 250_000));
    expect(res.status).toBe(200);

    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(after.status).toBe(PaymentStatus.REFUNDED);
    expect(await prisma.enrollment.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
  });

  it("keeps the access on a partial refund, and tells the owner", async () => {
    const { user, payment } = await aPaidStudent();

    const res = await delivery(refundEvent(payment.providerRef!, 50_000, 250_000));
    expect(res.status).toBe(200);

    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(after.status).toBe(PaymentStatus.PAID);
    expect(after.needsReview).toBe("partial_refund");
    expect(await prisma.enrollment.count({ where: { userId: user.id, revokedAt: null } })).toBe(1);
  });

  it("gives a launch place back after a full refund", async () => {
    await aCourse({ seats: 1 });
    const { user, cookies } = await aStudent();
    await request(app).post("/api/checkout/card").set("Cookie", cookies).send({ code: null });
    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    fake.pay(payment.sessionId!);
    await delivery(paidEvent(fake.session(payment.sessionId!)));

    expect(((await request(app).get("/api/offer")).body as OfferBody).seatsLeft).toBe(0);

    const paid = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    await delivery(refundEvent(paid.providerRef!, 150_000, 150_000));

    // Counted from the payments themselves, so nothing had to be decremented.
    expect(((await request(app).get("/api/offer")).body as OfferBody).seatsLeft).toBe(1);
  });
});

describe("a price below what a card can take", () => {
  /*
   * XPay refuses a session under EGP 50 outright, and a coupon can easily
   * take a price under it. What the student used to see was the button, the
   * press, and "it did not go through" — with nothing on the row, in a log or
   * on the page to say that the amount was the reason.
   */
  const MINIMUM = 5_000;

  /** A course and a coupon that together land under the floor. */
  async function underTheFloor(payCents: number) {
    await aCourse({ priceCents: 10_000 });
    await aCoupon({ code: "DEEP", percentOff: 100 - payCents / 100 });
    return aStudent();
  }

  it("refuses the card, naming the floor, and creates nothing", async () => {
    const { cookies } = await underTheFloor(4_000);

    const res = await request(app)
      .post("/api/checkout/card")
      .set("Cookie", cookies)
      .send({ code: "DEEP", lang: "ar" });

    expect(res.status).toBe(409);
    expect((res.body as ErrorBody).error.code).toBe("AMOUNT_BELOW_CARD_MINIMUM");

    // Refused before anything exists: no row, no session at XPay, no hold
    // against the launch places.
    expect(await prisma.payment.count()).toBe(0);
    expect(fake.sessions).toHaveLength(0);
    expect(await prisma.enrollment.count()).toBe(0);
  });

  it("takes a card at exactly the floor", async () => {
    // The boundary itself is payable: fifty pounds is the least, not the
    // first amount refused.
    const { cookies } = await underTheFloor(MINIMUM);

    const res = await request(app)
      .post("/api/checkout/card")
      .set("Cookie", cookies)
      .send({ code: "DEEP", lang: "ar" });

    expect(res.status).toBe(200);
    expect(fake.requests[0]?.amountCents).toBe(MINIMUM);
  });

  it("still lets the same student pay by transfer", async () => {
    // InstaPay has no floor. The card being unavailable must never read as
    // the course being unbuyable.
    const { cookies } = await underTheFloor(4_000);

    const res = await request(app)
      .post("/api/checkout/instapay")
      .set("Cookie", cookies)
      .send({ code: "DEEP", lang: "ar" });

    expect(res.status).toBe(200);
    expect((res.body as { amountCents: number }).amountCents).toBe(4_000);
  });

  it("tells the quote, so the page never draws a button that cannot work", async () => {
    await aCourse({ priceCents: 10_000 });
    await aCoupon({ code: "DEEP", percentOff: 60 });

    const below = await request(app).post("/api/checkout/quote").send({ code: "DEEP" });
    expect(below.status).toBe(200);
    expect((below.body as { payCents: number }).payCents).toBe(4_000);
    expect((below.body as { cardPayable: boolean }).cardPayable).toBe(false);
    expect((below.body as { cardMinimumCents: number }).cardMinimumCents).toBe(MINIMUM);

    const above = await request(app).post("/api/checkout/quote").send({ code: null });
    expect((above.body as { cardPayable: boolean }).cardPayable).toBe(true);
  });
});

describe("the name XPay puts in front of the buyer", () => {
  /*
   * XPay shows the line item's name on its own page. It was always the one
   * stored English name, so a student reading an Arabic page and choosing to
   * pay in Arabic arrived at the payment form and was shown "AI Commercials".
   */
  const press = (cookies: string, lang: "ar" | "en") =>
    request(app).post("/api/checkout/card").set("Cookie", cookies).send({ code: null, lang });

  it("is the Arabic name to somebody buying in Arabic", async () => {
    const course = await aCourse();
    await prisma.course.update({
      where: { id: course.id },
      data: { titleAr: "صناعة الإعلانات بالذكاء الاصطناعي" },
    });
    const { cookies } = await aStudent();

    await press(cookies, "ar").expect(200);
    expect(fake.requests[0]?.productName).toBe("صناعة الإعلانات بالذكاء الاصطناعي");
    expect(fake.requests[0]?.locale).toBe("ar");
  });

  it("is the English name to somebody buying in English", async () => {
    const course = await aCourse();
    await prisma.course.update({
      where: { id: course.id },
      data: { titleAr: "صناعة الإعلانات بالذكاء الاصطناعي" },
    });
    const { cookies } = await aStudent();

    await press(cookies, "en").expect(200);
    expect(fake.requests[0]?.productName).toBe("AI Commercials");
  });

  it("falls back to the English name while the owner has written no Arabic one", async () => {
    // A line item with no name is worse than one in the wrong language, and
    // this is exactly what happened before the column existed.
    await aCourse();
    const { cookies } = await aStudent();

    await press(cookies, "ar").expect(200);
    expect(fake.requests[0]?.productName).toBe("AI Commercials");
  });

  it("treats a name of only spaces as none at all", async () => {
    const course = await aCourse();
    await prisma.course.update({ where: { id: course.id }, data: { titleAr: "   " } });
    const { cookies } = await aStudent();

    await press(cookies, "ar").expect(200);
    expect(fake.requests[0]?.productName).toBe("AI Commercials");
  });
});
