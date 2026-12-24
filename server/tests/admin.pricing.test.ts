/**
 * The owner's price card and coupons.
 *
 * Two things are being protected here. One is that only the owner can change
 * what a course costs — a student who could would simply set it to a pound.
 * The other is that a coupon is never destroyed: it explains a payment, and
 * the dashboard's "remove" has to mean "switch off".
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
  errorOf,
  type OwnerAccount,
  resetDatabase,
  settleEmail,
  setUpOwner,
  signInStudent,
} from "./setup/helpers.js";

let owner: OwnerAccount;
let adminJar: string;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
  owner = await setUpOwner();
  adminJar = await adminCookies(owner);
  const course = await createCourse({ isPublished: true });
  await prisma.course.update({ where: { id: course.id }, data: { priceCents: 600_000 } });
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
});

const asOwner = {
  getPricing: () => request(app).get("/api/admin/pricing").set("Cookie", adminJar),
  putPricing: (body: object) =>
    request(app).put("/api/admin/pricing").set("Cookie", adminJar).send(body),
  getCoupons: () => request(app).get("/api/admin/coupons").set("Cookie", adminJar),
  postCoupon: (body: object) =>
    request(app).post("/api/admin/coupons").set("Cookie", adminJar).send(body),
  patchCoupon: (id: string, body: object) =>
    request(app).patch(`/api/admin/coupons/${id}`).set("Cookie", adminJar).send(body),
};

type Offer = {
  priceCents: number;
  fullPriceCents: number;
  offerIsRunning: boolean;
  seatsLeft: number | null;
};

type CouponRow = {
  id: string;
  code: string;
  percentOff: number | null;
  amountCents: number | null;
  maxUses: number | null;
  endsAt: string | null;
  isActive: boolean;
  uses: number;
  payCents: number;
};

describe("who may touch the price", () => {
  const routes = [
    ["get", "/api/admin/pricing"],
    ["put", "/api/admin/pricing"],
    ["get", "/api/admin/coupons"],
    ["post", "/api/admin/coupons"],
    ["patch", "/api/admin/coupons/whatever"],
  ] as const;

  it("refuses somebody signed out, on every one of them", async () => {
    for (const [method, path] of routes) {
      const res = await request(app)[method](path).send({});
      expect(res.status, `${method} ${path}`).toBe(401);
    }
  });

  it("tells a signed-in student there is nothing there", async () => {
    // A student's ordinary session is not an owner's. If any of these let one
    // through, the course costs whatever that student says it costs.
    //
    // 404 rather than 403, which is `requireAdmin`'s deliberate answer
    // throughout: somebody holding a valid session who is not the owner is
    // told the route does not exist, rather than that it exists and is not
    // for them.
    const student = await createUser({ emailVerified: true });
    const theirs = await signInStudent(student);

    for (const [method, path] of routes) {
      const res = await request(app)[method](path).set("Cookie", theirs).send({});
      expect(res.status, `${method} ${path}`).toBe(404);
    }
  });
});

describe("setting the price", () => {
  it("saves a full price with no offer", async () => {
    const res = await asOwner
      .putPricing({ pricePounds: 5000, offerPricePounds: null, offerSeats: null, offerIsOn: false })
      .expect(200);

    const body = res.body as Offer;
    expect(body.priceCents).toBe(500_000);
    expect(body.offerIsRunning).toBe(false);
  });

  it("saves a launch offer", async () => {
    const body = (
      await asOwner
        .putPricing({
          pricePounds: 6000,
          offerPricePounds: 4000,
          offerSeats: 50,
          offerIsOn: true,
        })
        .expect(200)
    ).body as Offer;

    expect(body.priceCents).toBe(400_000);
    expect(body.fullPriceCents).toBe(600_000);
    expect(body.seatsLeft).toBe(50);
  });

  it("refuses an offer dearer than the full price", async () => {
    const res = await asOwner.putPricing({
      pricePounds: 4000,
      offerPricePounds: 6000,
      offerSeats: 50,
      offerIsOn: true,
    });

    expect(res.status).toBe(422);
    expect(errorOf(res).code).toBe("VALIDATION_FAILED");
  });

  it("refuses an offer that is the same as the full price", async () => {
    const res = await asOwner.putPricing({
      pricePounds: 4000,
      offerPricePounds: 4000,
      offerSeats: 50,
      offerIsOn: true,
    });
    expect(res.status).toBe(422);
  });

  it("refuses an offer with no price or no places", async () => {
    for (const body of [
      { pricePounds: 6000, offerPricePounds: null, offerSeats: 50, offerIsOn: true },
      { pricePounds: 6000, offerPricePounds: 4000, offerSeats: null, offerIsOn: true },
    ]) {
      expect((await asOwner.putPricing(body)).status).toBe(422);
    }
  });

  it("refuses a price that is not a whole number of pounds, or is nothing", async () => {
    for (const pricePounds of [0, -100, 1.5, "4000", null]) {
      const res = await asOwner.putPricing({
        pricePounds,
        offerPricePounds: null,
        offerSeats: null,
        offerIsOn: false,
      });
      expect(res.status, `price ${String(pricePounds)}`).toBe(422);
    }
  });

  it("refuses a body with something unexpected in it", async () => {
    const res = await asOwner.putPricing({
      pricePounds: 4000,
      offerPricePounds: null,
      offerSeats: null,
      offerIsOn: false,
      secretDiscount: true,
    });
    expect(res.status).toBe(422);
  });

  it("keeps the places already sold when the offer is only paused", async () => {
    await asOwner
      .putPricing({ pricePounds: 6000, offerPricePounds: 4000, offerSeats: 50, offerIsOn: true })
      .expect(200);
    const startedFirst = await startedAt();

    await asOwner
      .putPricing({ pricePounds: 6000, offerPricePounds: 4000, offerSeats: 50, offerIsOn: false })
      .expect(200);
    await asOwner
      .putPricing({ pricePounds: 6000, offerPricePounds: 4000, offerSeats: 50, offerIsOn: true })
      .expect(200);

    // Same offer, same clock: pausing and resuming is not a new launch.
    expect((await startedAt())?.getTime()).toBe(startedFirst?.getTime());
  });

  it("starts the count afresh when the offer itself changes", async () => {
    await asOwner
      .putPricing({ pricePounds: 6000, offerPricePounds: 4000, offerSeats: 50, offerIsOn: true })
      .expect(200);
    const first = await startedAt();

    await new Promise((resolve) => setTimeout(resolve, 5));
    await asOwner
      .putPricing({ pricePounds: 6000, offerPricePounds: 3500, offerSeats: 50, offerIsOn: true })
      .expect(200);

    // A different price is a different offer. Counting the old sales against
    // it would end it before anybody saw it.
    expect((await startedAt())?.getTime()).toBeGreaterThan(first?.getTime() ?? 0);
  });

  it("writes down who changed it", async () => {
    await asOwner
      .putPricing({ pricePounds: 5500, offerPricePounds: null, offerSeats: null, offerIsOn: false })
      .expect(200);

    const entry = await prisma.auditLog.findFirst({
      where: { action: "pricing.changed" },
      orderBy: { createdAt: "desc" },
    });

    expect(entry).not.toBeNull();
    expect(entry?.actorId).toBe(owner.user.id);
  });
});

async function startedAt(): Promise<Date | null> {
  const course = await prisma.course.findFirst({ orderBy: { createdAt: "asc" } });
  return course?.offerStartedAt ?? null;
}

describe("coupons", () => {
  beforeEach(async () => {
    await asOwner
      .putPricing({ pricePounds: 6000, offerPricePounds: 4000, offerSeats: 50, offerIsOn: true })
      .expect(200);
  });

  it("makes one, with the code in upper case", async () => {
    const row = (await asOwner.postCoupon({ code: "launch10", percentOff: 10 }).expect(201))
      .body as CouponRow;

    expect(row.code).toBe("LAUNCH10");
    expect(row.percentOff).toBe(10);
    expect(row.uses).toBe(0);
    // What a student would pay with it today: the figure the table shows.
    expect(row.payCents).toBe(360_000);
  });

  it("makes one for a flat amount", async () => {
    const row = (await asOwner.postCoupon({ code: "FRIENDS", amountPounds: 500 }).expect(201))
      .body as CouponRow;

    expect(row.amountCents).toBe(50_000);
    expect(row.payCents).toBe(350_000);
  });

  it("refuses one that is both a percentage and an amount", async () => {
    const res = await asOwner.postCoupon({ code: "BOTH", percentOff: 10, amountPounds: 500 });
    expect(res.status).toBe(422);
  });

  it("refuses one that is neither", async () => {
    expect((await asOwner.postCoupon({ code: "NEITHER" })).status).toBe(422);
  });

  it("refuses a code that is not letters and digits, 3 to 20 long", async () => {
    for (const code of ["ab", "a".repeat(21), "WITH SPACE", "HALF-OFF", "جديد", ""]) {
      const res = await asOwner.postCoupon({ code, percentOff: 10 });
      expect(res.status, `code ${code}`).toBe(422);
    }
  });

  it("refuses a percentage outside 1 to 99", async () => {
    for (const percentOff of [0, 100, -5, 1.5]) {
      expect((await asOwner.postCoupon({ code: "PCT", percentOff })).status).toBe(422);
    }
  });

  it("refuses a second coupon with the same code, whatever the case", async () => {
    await asOwner.postCoupon({ code: "ONLYONE", percentOff: 10 }).expect(201);

    const res = await asOwner.postCoupon({ code: "onlyone", percentOff: 20 });
    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("COUPON_EXISTS");
  });

  it("keeps a last day as the end of that day in Cairo", async () => {
    const row = (
      await asOwner.postCoupon({ code: "JAN", percentOff: 10, endsOn: "2027-01-31" }).expect(201)
    ).body as CouponRow;

    // 23:59:59.999 in Cairo is 21:59:59.999 UTC — so a student in Cairo has
    // the whole of the 31st, which is what "ends 31 January" means to them.
    expect(row.endsAt).toBe("2027-01-31T21:59:59.999Z");
  });

  it("refuses a last day that is not a date", async () => {
    for (const endsOn of ["31/01/2027", "soon", "2027-13-45x"]) {
      expect((await asOwner.postCoupon({ code: "BADDAY", percentOff: 10, endsOn })).status).toBe(
        422,
      );
    }
  });

  it("lists them newest first, with the price each one makes", async () => {
    await asOwner.postCoupon({ code: "FIRST", percentOff: 10 }).expect(201);
    await asOwner.postCoupon({ code: "SECOND", amountPounds: 500 }).expect(201);

    const body = (await asOwner.getCoupons().expect(200)).body as {
      coupons: CouponRow[];
      currentPriceCents: number;
    };

    expect(body.coupons.map((c) => c.code)).toEqual(["SECOND", "FIRST"]);
    expect(body.currentPriceCents).toBe(400_000);
  });

  it("counts a use the same way the limit counts one", async () => {
    /*
     * The table used to count paid uses only, while `maxUses` is enforced
     * against paid uses *and* live holds. So the owner could read "1 of 2
     * used" while the third student was being refused — two numbers for one
     * thing, and the one on his screen was the one that was not true.
     */
    const made = (await asOwner.postCoupon({ code: "HELD", percentOff: 10, maxUses: 2 }).expect(201))
      .body as CouponRow;

    const course = await prisma.course.findFirstOrThrow({ select: { id: true } });
    const student = await createUser({ emailVerified: true });

    // One student on the provider's page with the code: not paid, but holding
    // a use, which is exactly what stops it going to one student too many.
    await prisma.payment.create({
      data: {
        userId: student.id,
        courseId: course.id,
        provider: PaymentProvider.XPAY,
        status: PaymentStatus.PENDING,
        amountCents: 360_000,
        currency: "EGP",
        couponId: made.id,
        holdsUntil: new Date(Date.now() + 60_000),
      },
    });

    const held = (await asOwner.getCoupons().expect(200)).body as { coupons: CouponRow[] };
    expect(held.coupons.find((c) => c.code === "HELD")?.uses).toBe(1);

    // And it stops counting by itself when the hold lapses.
    await prisma.payment.updateMany({
      where: { couponId: made.id },
      data: { holdsUntil: new Date(Date.now() - 1_000) },
    });
    const lapsed = (await asOwner.getCoupons().expect(200)).body as { coupons: CouponRow[] };
    expect(lapsed.coupons.find((c) => c.code === "HELD")?.uses).toBe(0);
  });

  it("switches one off, and does not delete it", async () => {
    const made = (await asOwner.postCoupon({ code: "PAUSED", percentOff: 10 }).expect(201))
      .body as CouponRow;

    const off = (await asOwner.patchCoupon(made.id, { isActive: false }).expect(200))
      .body as CouponRow;
    expect(off.isActive).toBe(false);

    // Still there. A coupon explains a payment; deleting one turns every
    // amount behind it into a mystery.
    expect(await prisma.coupon.findUnique({ where: { id: made.id } })).not.toBeNull();
  });

  it("has no way to delete one at all", async () => {
    const made = (await asOwner.postCoupon({ code: "KEPT", percentOff: 10 }).expect(201))
      .body as CouponRow;

    const res = await request(app)
      .delete(`/api/admin/coupons/${made.id}`)
      .set("Cookie", adminJar);

    expect(res.status).toBe(404);
    expect(await prisma.coupon.findUnique({ where: { id: made.id } })).not.toBeNull();
  });

  it("says so plainly when the coupon is not there", async () => {
    const res = await asOwner.patchCoupon("nosuchcoupon", { isActive: false });
    expect(res.status).toBe(404);
  });

  it("writes down making one and switching it off", async () => {
    const made = (await asOwner.postCoupon({ code: "AUDITED", percentOff: 10 }).expect(201))
      .body as CouponRow;
    await asOwner.patchCoupon(made.id, { isActive: false }).expect(200);

    const actions = await prisma.auditLog.findMany({
      where: { targetType: "coupon", targetId: made.id },
      orderBy: { createdAt: "asc" },
    });

    expect(actions.map((row) => row.action)).toEqual(["coupon.created", "coupon.disabled"]);
    for (const row of actions) expect(row.actorId).toBe(owner.user.id);
  });
});

describe("what the grant dialog suggests", () => {
  it("is what a student pays today, not the full price", async () => {
    // While the launch is running, somebody who transferred money
    // transferred 4,000. Suggesting 6,000 is a figure the owner has to
    // correct on every single grant.
    await asOwner
      .putPricing({ pricePounds: 6000, offerPricePounds: 4000, offerSeats: 50, offerIsOn: true })
      .expect(200);

    const student = await createUser({ emailVerified: true });
    const detail = (
      await request(app).get(`/api/admin/students/${student.id}`).set("Cookie", adminJar).expect(200)
    ).body as { course: { priceCents: number } | null };

    expect(detail.course?.priceCents).toBe(400_000);
  });

  it("is the full price once the launch places are gone", async () => {
    await asOwner
      .putPricing({ pricePounds: 6000, offerPricePounds: 4000, offerSeats: 1, offerIsOn: true })
      .expect(200);

    // One paid place, and the only one there was.
    const buyer = await createUser();
    const payment = await prisma.payment.create({
      data: {
        userId: buyer.id,
        courseId: (await prisma.course.findFirstOrThrow()).id,
        provider: PaymentProvider.XPAY,
        amountCents: 400_000,
        status: PaymentStatus.PAID,
        paidAt: new Date(),
      },
    });
    await prisma.enrollment.create({
      data: {
        userId: buyer.id,
        courseId: payment.courseId,
        source: EnrollmentSource.CARD,
        paymentId: payment.id,
      },
    });

    const student = await createUser({ emailVerified: true });
    const detail = (
      await request(app).get(`/api/admin/students/${student.id}`).set("Cookie", adminJar).expect(200)
    ).body as { course: { priceCents: number } | null };

    expect(detail.course?.priceCents).toBe(600_000);
  });
});
