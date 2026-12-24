/**
 * The two read-only pages: Overview and Payments.
 *
 * What is worth proving here is not that the numbers come back — it is that
 * they are the *same* numbers the rest of the server already gives. The
 * launch offer in particular: the owner looks at the seats on this page and
 * at the price card on another, and the day those two disagree is the day
 * neither can be trusted.
 */

import { PaymentProvider, PaymentStatus, AssetStatus } from "@prisma/client";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  adminCookies,
  createCourse,
  createLesson,
  createModule,
  createUser,
  enrol,
  giveLessonVideo,
  resetDatabase,
  setUpOwner,
  type OwnerAccount,
} from "./setup/helpers.js";

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

/** The Cairo wall-clock date of an instant, which is what the page counts by. */
function cairoDay(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}

async function signedIn(): Promise<{ owner: OwnerAccount; cookies: string }> {
  const owner = await setUpOwner();
  const cookies = await adminCookies(owner);
  await prisma.adminTwoFactor.updateMany({ data: { lastUsedStep: null } });
  return { owner, cookies };
}

/** A paid payment with an enrolment behind it, which is what a seat is. */
async function sell(
  courseId: string,
  options: { email: string; amountCents: number; paidAt: Date; ref?: string },
) {
  const user = await createUser({ email: options.email, emailVerified: true });
  const payment = await prisma.payment.create({
    data: {
      userId: user.id,
      courseId,
      provider: PaymentProvider.XPAY,
      providerRef: options.ref ?? `ref-${Math.random().toString(36).slice(2, 10)}`,
      amountCents: options.amountCents,
      status: PaymentStatus.PAID,
      paidAt: options.paidAt,
      createdAt: options.paidAt,
    },
  });

  const enrolment = await enrol(user.id, courseId);
  await prisma.payment.update({ where: { id: payment.id }, data: { enrollment: { connect: { id: enrolment.id } } } });
  return { user, payment };
}

/** An instant this month, in Cairo, on the given day of it. */
function thisMonthOn(dayOfMonth: number): Date {
  const [year, month] = cairoDay(new Date()).split("-");
  // Midday Cairo is 10:00 UTC in winter and 09:00 in summer; either way the
  // Cairo date of this instant is the day asked for, which is the point.
  return new Date(Date.UTC(Number(year), Number(month) - 1, dayOfMonth, 10, 0, 0));
}

type OverviewBody = {
  now: string;
  today: string;
  month: { year: number; month: number; days: { day: string; joined: number; amountCents: number; emails: string[] }[] };
  takenCents: number;
  joined: number;
  currency: string;
  offer: { isRunning: boolean; seatsLeft: number | null; seatsTotal: number | null; priceCents: number; fullPriceCents: number };
  waiting: {
    lessonsWithoutVideo: number;
    modulesWithoutTitle: number;
    noWhatsappNumber: boolean;
    noPrice: boolean;
    courseUnpublished: boolean;
    flaggedStudents: number;
  };
};

describe("GET /api/admin/overview", () => {
  it("adds up this month's paid payments, and says who they were", async () => {
    const { cookies } = await signedIn();
    const course = await createCourse({ isPublished: true });

    await sell(course.id, { email: "one@example.com", amountCents: 400_000, paidAt: thisMonthOn(3) });
    await sell(course.id, { email: "two@example.com", amountCents: 350_000, paidAt: thisMonthOn(3) });
    await sell(course.id, { email: "three@example.com", amountCents: 400_000, paidAt: thisMonthOn(7) });

    const res = await request(app).get("/api/admin/overview").set("Cookie", cookies);
    expect(res.status).toBe(200);

    const body = res.body as OverviewBody;
    expect(body.takenCents).toBe(1_150_000);
    expect(body.joined).toBe(3);

    const third = body.month.days.find((day) => day.day.endsWith("-03"));
    expect(third?.joined).toBe(2);
    expect(third?.amountCents).toBe(750_000);
    expect(third?.emails.sort()).toEqual(["one@example.com", "two@example.com"]);
  });

  it("has a block for every day of the month, empty ones included", async () => {
    const { cookies } = await signedIn();
    await createCourse({ isPublished: true });

    const res = await request(app).get("/api/admin/overview").set("Cookie", cookies);
    const body = res.body as OverviewBody;

    const expected = new Date(Date.UTC(body.month.year, body.month.month, 0)).getUTCDate();
    expect(body.month.days).toHaveLength(expected);
    expect(body.month.days.every((day) => day.joined === 0)).toBe(true);
    expect(body.today).toBe(cairoDay(new Date()));
  });

  it("leaves out a payment that is only pending, and one from last month", async () => {
    const { cookies } = await signedIn();
    const course = await createCourse({ isPublished: true });

    const user = await createUser({ email: "waiting@example.com", emailVerified: true });
    await prisma.payment.create({
      data: {
        userId: user.id,
        courseId: course.id,
        provider: PaymentProvider.INSTAPAY,
        amountCents: 400_000,
        status: PaymentStatus.PENDING,
      },
    });

    const lastMonth = new Date(thisMonthOn(1).getTime() - 5 * 24 * 60 * 60 * 1000);
    await sell(course.id, { email: "old@example.com", amountCents: 999_000, paidAt: lastMonth });

    const res = await request(app).get("/api/admin/overview").set("Cookie", cookies);
    const body = res.body as OverviewBody;

    expect(body.takenCents).toBe(0);
    expect(body.joined).toBe(0);
  });

  it("reads the launch offer from the pricing service, never a second count", async () => {
    const { cookies } = await signedIn();
    const course = await createCourse({ isPublished: true });
    await prisma.course.update({
      where: { id: course.id },
      data: {
        priceCents: 600_000,
        offerPriceCents: 400_000,
        offerSeats: 50,
        offerIsOn: true,
        offerStartedAt: thisMonthOn(1),
      },
    });

    await sell(course.id, { email: "seat@example.com", amountCents: 400_000, paidAt: thisMonthOn(2) });

    const [mine, theirs] = await Promise.all([
      request(app).get("/api/admin/overview").set("Cookie", cookies),
      request(app).get("/api/offer"),
    ]);

    const body = mine.body as OverviewBody;
    const offer = theirs.body as { seatsLeft: number; seatsTotal: number; priceCents: number };

    expect(body.offer.seatsTotal).toBe(50);
    expect(body.offer.seatsLeft).toBe(49);
    expect(body.offer.isRunning).toBe(true);
    // The same answer the price the student is quoted comes from.
    expect(body.offer.seatsLeft).toBe(offer.seatsLeft);
    expect(body.offer.priceCents).toBe(offer.priceCents);
  });

  it("counts what is waiting for the owner", async () => {
    const { cookies, owner } = await signedIn();
    const course = await createCourse({ isPublished: false });
    const module = await createModule(course.id, "Foundations", 1);
    await createModule(course.id, "", 2);

    const ready = await createLesson(module.id, "One", 1, { isPublished: true });
    await giveLessonVideo(ready.id, owner.user.id, AssetStatus.READY);

    await createLesson(module.id, "Two", 2, { isPublished: true });
    const working = await createLesson(module.id, "Three", 3, { isPublished: true });
    await giveLessonVideo(working.id, owner.user.id, AssetStatus.PROCESSING);

    // Not published, so not waiting on anybody.
    await createLesson(module.id, "Four", 4, { isPublished: false });

    const res = await request(app).get("/api/admin/overview").set("Cookie", cookies);
    const body = res.body as OverviewBody;

    expect(body.waiting.lessonsWithoutVideo).toBe(2);
    expect(body.waiting.modulesWithoutTitle).toBe(1);
    expect(body.waiting.courseUnpublished).toBe(true);
    expect(body.waiting.noWhatsappNumber).toBe(true);
    expect(body.waiting.noPrice).toBe(false);
    expect(body.waiting.flaggedStudents).toBe(0);
  });

  it("says nothing is waiting once the WhatsApp number is there", async () => {
    const { cookies } = await signedIn();
    await createCourse({ isPublished: true });
    await prisma.siteSettings.upsert({
      where: { id: "site" },
      create: { id: "site", brandName: "Mohamed Fayed", whatsappNumber: "+20 10 1234 5678" },
      update: { whatsappNumber: "+20 10 1234 5678" },
    });

    const res = await request(app).get("/api/admin/overview").set("Cookie", cookies);
    const body = res.body as OverviewBody;

    expect(body.waiting.noWhatsappNumber).toBe(false);
    expect(body.waiting.courseUnpublished).toBe(false);
  });

  it("writes nothing", async () => {
    const { cookies } = await signedIn();
    const course = await createCourse({ isPublished: true });
    await sell(course.id, { email: "one@example.com", amountCents: 400_000, paidAt: thisMonthOn(3) });

    const before = await prisma.course.findUniqueOrThrow({ where: { id: course.id } });
    // Setting the owner up writes audit rows of its own, so what matters is
    // that reading the page adds none.
    const audited = await prisma.auditLog.count();

    await request(app).get("/api/admin/overview").set("Cookie", cookies);

    const after = await prisma.course.findUniqueOrThrow({ where: { id: course.id } });
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
    expect(await prisma.auditLog.count()).toBe(audited);
  });
});
