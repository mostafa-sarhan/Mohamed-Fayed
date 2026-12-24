/**
 * The price a visitor is shown, and the quote a student gets.
 *
 * The thing these tests are really protecting is that **no route takes a
 * price from the client**. Every amount below comes out of the server, and
 * the only thing a student is allowed to send is a coupon code.
 */

import { EnrollmentSource, PaymentProvider, PaymentStatus } from "@prisma/client";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  adminCookies,
  clearFakeMailer,
  createCourse,
  createUser,
  enrol,
  errorOf,
  type OwnerAccount,
  resetDatabase,
  settleEmail,
  setUpOwner,
  signInStudent,
} from "./setup/helpers.js";

let owner: OwnerAccount;
let adminJar: string;
let courseId: string;

const POUND = 100;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
  owner = await setUpOwner();
  adminJar = await adminCookies(owner);
  const course = await createCourse({ isPublished: true });
  courseId = course.id;
  await prisma.course.update({
    where: { id: courseId },
    data: { priceCents: 600_000 },
  });
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
});

type OfferBody = {
  priceCents: number;
  fullPriceCents: number;
  offerIsRunning: boolean;
  seatsLeft: number | null;
  seatsTotal: number | null;
  currency: string;
  isEnrollmentOpen: boolean;
};

type QuoteBody = {
  listPriceCents: number;
  discountCents: number;
  payCents: number;
  couponApplied: boolean;
  couponCode: string | null;
};

/** Turns the launch offer on, the way the dashboard would. */
async function startOffer(seats: number, priceCents = 400_000) {
  await request(app)
    .put("/api/admin/pricing")
    .set("Cookie", adminJar)
    .send({
      pricePounds: 6000,
      offerPricePounds: priceCents / POUND,
      offerSeats: seats,
      offerIsOn: true,
    })
    .expect((res) => {
      if (res.status !== 200) throw new Error(`startOffer: ${res.status} ${JSON.stringify(res.body)}`);
    });
}

/** A paid payment with a live enrolment behind it: one launch place taken. */
async function sellAPlace(options: { paid?: boolean; revoked?: boolean } = {}) {
  const student = await createUser();

  // The payment first: the enrolment points at it, not the other way round.
  const payment = await prisma.payment.create({
    data: {
      userId: student.id,
      courseId,
      provider: PaymentProvider.XPAY,
      amountCents: 400_000,
      status: options.paid === false ? PaymentStatus.PENDING : PaymentStatus.PAID,
      ...(options.paid === false ? {} : { paidAt: new Date() }),
    },
  });

  await prisma.enrollment.create({
    data: {
      userId: student.id,
      courseId,
      source: EnrollmentSource.CARD,
      paymentId: payment.id,
      ...(options.revoked === true ? { revokedAt: new Date() } : {}),
    },
  });

  return student;
}

describe("GET /api/offer", () => {
  it("is public — a visitor who is not signed in sees the price", async () => {
    // The home page reads this before anybody has an account.
    const res = await request(app).get("/api/offer").expect(200);
    const body = res.body as OfferBody;

    expect(body.priceCents).toBe(600_000);
    expect(body.fullPriceCents).toBe(600_000);
    expect(body.offerIsRunning).toBe(false);
    expect(body.currency).toBe("EGP");
  });

  it("shows the launch price and the places left while the offer runs", async () => {
    await startOffer(50);

    const body = (await request(app).get("/api/offer").expect(200)).body as OfferBody;
    expect(body.priceCents).toBe(400_000);
    expect(body.fullPriceCents).toBe(600_000);
    expect(body.offerIsRunning).toBe(true);
    expect(body.seatsLeft).toBe(50);
    expect(body.seatsTotal).toBe(50);
  });

  it("counts a sold place against the offer", async () => {
    await startOffer(3);
    await sellAPlace();

    const body = (await request(app).get("/api/offer").expect(200)).body as OfferBody;
    expect(body.seatsLeft).toBe(2);
    expect(body.priceCents).toBe(400_000);
  });

  it("does not count a payment that has not been paid", async () => {
    // An InstaPay transfer waiting to be approved holds nothing: otherwise
    // somebody could sit on the last place by never paying for it.
    await startOffer(3);
    await sellAPlace({ paid: false });

    expect(((await request(app).get("/api/offer")).body as OfferBody).seatsLeft).toBe(3);
  });

  it("gives a place back when the enrolment is revoked", async () => {
    await startOffer(3);
    await sellAPlace({ revoked: true });

    expect(((await request(app).get("/api/offer")).body as OfferBody).seatsLeft).toBe(3);
  });

  it("does not count a free grant", async () => {
    // Giving somebody the course should not cost a paying student their
    // launch price.
    await startOffer(3);
    const lucky = await createUser();
    await enrol(lucky.id, courseId);

    expect(((await request(app).get("/api/offer")).body as OfferBody).seatsLeft).toBe(3);
  });

  it("returns to the full price by itself when the places run out", async () => {
    await startOffer(2);
    await sellAPlace();
    await sellAPlace();

    const body = (await request(app).get("/api/offer").expect(200)).body as OfferBody;
    expect(body.priceCents).toBe(600_000);
    expect(body.offerIsRunning).toBe(false);
    expect(body.seatsLeft).toBe(0);
  });

  it("does not count places sold before this offer started", async () => {
    // Otherwise a second launch opens with its seats already gone.
    await sellAPlace();
    await sellAPlace();
    await startOffer(2);

    expect(((await request(app).get("/api/offer")).body as OfferBody).seatsLeft).toBe(2);
  });

  it("says nothing about who bought what", async () => {
    await startOffer(3);
    const buyer = await sellAPlace();

    const text = JSON.stringify((await request(app).get("/api/offer")).body);
    expect(text).not.toContain(buyer.email);
    expect(text).not.toContain(buyer.id);
  });
});

describe("POST /api/checkout/quote", () => {
  let student: { id: string; email: string };
  let jar: string;

  beforeEach(async () => {
    student = await createUser({ emailVerified: true });
    jar = await signInStudent(student);
    await startOffer(50);
  });

  /** Not async: the caller chains `.expect()` on the supertest request. */
  function makeCoupon(body: Record<string, unknown>) {
    return request(app).post("/api/admin/coupons").set("Cookie", adminJar).send(body);
  }

  it("refuses somebody who is not signed in", async () => {
    const res = await request(app).post("/api/checkout/quote").send({ code: "LAUNCH10" });
    expect(res.status).toBe(401);
  });

  it("refuses somebody whose email is not confirmed", async () => {
    // A quote is the step before a payment, and an unconfirmed address
    // cannot be sent a receipt.
    const unconfirmed = await createUser();
    const theirs = await signInStudent(unconfirmed);

    const res = await request(app).post("/api/checkout/quote").set("Cookie", theirs).send({});
    expect(res.status).toBe(403);
  });

  it("gives the current price with no coupon", async () => {
    const res = await request(app)
      .post("/api/checkout/quote")
      .set("Cookie", jar)
      .send({})
      .expect(200);

    const body = res.body as QuoteBody;
    expect(body.payCents).toBe(400_000);
    expect(body.discountCents).toBe(0);
    expect(body.couponApplied).toBe(false);
  });

  it("takes a percentage off the current price", async () => {
    await makeCoupon({ code: "LAUNCH10", percentOff: 10 }).expect(201);

    const body = (
      await request(app)
        .post("/api/checkout/quote")
        .set("Cookie", jar)
        .send({ code: "LAUNCH10" })
        .expect(200)
    ).body as QuoteBody;

    // 10% off the 4,000 being charged today, not off the 6,000 nobody pays.
    expect(body.payCents).toBe(360_000);
    expect(body.couponApplied).toBe(true);
    expect(body.couponCode).toBe("LAUNCH10");
  });

  it("does not mind how the code was typed", async () => {
    await makeCoupon({ code: "FRIENDS", amountPounds: 500 }).expect(201);

    const body = (
      await request(app)
        .post("/api/checkout/quote")
        .set("Cookie", jar)
        .send({ code: "friends" })
        .expect(200)
    ).body as QuoteBody;

    expect(body.payCents).toBe(350_000);
    expect(body.couponCode).toBe("FRIENDS");
  });

  it("gives one identical answer for every code that does not work", async () => {
    // Unknown, switched off, out of date, used up. If these differed,
    // somebody could map out which codes exist by trying them.
    await makeCoupon({ code: "OFFNOW", percentOff: 50 }).expect(201);
    const off = (
      await request(app).get("/api/admin/coupons").set("Cookie", adminJar)
    ).body as { coupons: { id: string; code: string }[] };
    const target = off.coupons.find((c) => c.code === "OFFNOW");
    await request(app)
      .patch(`/api/admin/coupons/${target?.id ?? ""}`)
      .set("Cookie", adminJar)
      .send({ isActive: false })
      .expect(200);

    await makeCoupon({ code: "EXPIRED", percentOff: 50, endsOn: "2020-01-01" }).expect(201);

    const answers = await Promise.all(
      ["NEVEREXISTED", "OFFNOW", "EXPIRED"].map(async (code) =>
        request(app).post("/api/checkout/quote").set("Cookie", jar).send({ code }),
      ),
    );

    for (const res of answers) {
      expect(res.status).toBe(200);
      const body = res.body as QuoteBody;
      expect(body.couponApplied).toBe(false);
      expect(body.couponCode).toBeNull();
      expect(body.payCents).toBe(400_000);
    }

    // And the three bodies are byte-for-byte the same.
    const shapes = new Set(answers.map((res) => JSON.stringify(res.body)));
    expect(shapes.size).toBe(1);
  });

  it("refuses a code that is not a code at all", async () => {
    for (const code of ["", "ab", "a".repeat(21), "WITH SPACE", "DROP-TABLE"]) {
      const res = await request(app)
        .post("/api/checkout/quote")
        .set("Cookie", jar)
        .send({ code });

      expect(res.status).toBe(422);
      expect(errorOf(res).code).toBe("VALIDATION_FAILED");
    }
  });

  it("ignores a price the student tries to send", async () => {
    // The whole point. A route that trusted this would sell the course for
    // one pound to anybody who opened the network tab.
    const res = await request(app)
      .post("/api/checkout/quote")
      .set("Cookie", jar)
      .send({ payCents: 100, priceCents: 100, amountCents: 1 });

    // `.strict()` is not on this schema — an unknown key is simply not read —
    // so what matters is the answer, and the answer is the real price.
    expect(res.status).toBe(200);
    expect((res.body as QuoteBody).payCents).toBe(400_000);
  });

  it("stops somebody working through a list of guesses", async () => {
    const codes = Array.from({ length: 31 }, (_, i) => `GUESS${String(i).padStart(3, "0")}`);
    let refused = 0;

    for (const code of codes) {
      const res = await request(app).post("/api/checkout/quote").set("Cookie", jar).send({ code });
      if (res.status === 429) refused += 1;
    }

    expect(refused).toBeGreaterThan(0);
  });
});
