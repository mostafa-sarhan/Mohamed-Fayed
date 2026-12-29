/**
 * The Overview page, read only.
 *
 * Three things the owner wants on opening the dashboard: what the month has
 * brought in, when it came, and what is waiting for them to do. Nothing here
 * writes, and nothing here decides anything the rest of the server has
 * already decided — the launch offer in particular is read from the pricing
 * service that the public page and the price card both use, never counted a
 * second time here.
 */

import { AssetStatus, PaymentProvider, PaymentStatus, Role } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { currentOffer } from "../../../offer/services/offer.service.js";
import { allFlaggedIds } from "../students/filters.js";
import {
  cairoDay,
  cairoMonth,
  dayString,
  daysInMonth,
  startOfCairoDay,
  startOfNextCairoMonth,
} from "../../../../lib/time/cairo.js";

/** One day of the month, as the strip of blocks draws it. */
export type OverviewDay = {
  /** The Cairo date, 2026-12-24. */
  day: string;
  /** How many students joined that day: one block each. */
  joined: number;
  /** What those joins brought in, in piastres. */
  amountCents: number;
  /** Who they were, for the tooltip. Owner-only, like the rest of this. */
  emails: string[];
};

export type OverviewWaiting = {
  /** InstaPay transfers a student says he has made and nobody has checked. */
  transfers: number;
  /** Lessons that are published but have no video a student could watch. */
  lessonsWithoutVideo: number;
  /** Modules with nothing in the title box. */
  modulesWithoutTitle: number;
  noWhatsappNumber: boolean;
  noPrice: boolean;
  courseUnpublished: boolean;
  flaggedStudents: number;
};

export type OverviewResult = {
  /** When the answer was made, so the page can say "today" and mean it. */
  now: string;
  today: string;
  month: { year: number; month: number; days: OverviewDay[] };
  /** The month's takings and joins: the big sentence. */
  takenCents: number;
  joined: number;
  currency: string;
  offer: {
    isRunning: boolean;
    seatsLeft: number | null;
    seatsTotal: number | null;
    priceCents: number;
    fullPriceCents: number;
  };
  waiting: OverviewWaiting;
};

export async function getOverview(now: Date = new Date()): Promise<OverviewResult> {
  const { year, month } = cairoMonth(now);
  const from = startOfCairoDay(year, month, 1);
  const until = startOfNextCairoMonth(year, month);

  const [paid, offer, waiting] = await Promise.all([
    prisma.payment.findMany({
      where: { status: PaymentStatus.PAID, paidAt: { gte: from, lt: until } },
      select: { amountCents: true, paidAt: true, user: { select: { email: true } } },
      orderBy: { paidAt: "asc" },
    }),
    currentOffer(),
    whatIsWaiting(),
  ]);

  // Every day of the month exists, empty or not: the strip draws a column
  // per day, and a gap in the data would be a gap in the row rather than a
  // day with nothing in it.
  const byDay = new Map<string, OverviewDay>();
  for (let day = 1; day <= daysInMonth(year, month); day += 1) {
    const key = dayString(year, month, day);
    byDay.set(key, { day: key, joined: 0, amountCents: 0, emails: [] });
  }

  let takenCents = 0;
  for (const payment of paid) {
    takenCents += payment.amountCents;
    if (payment.paidAt === null) continue;

    const entry = byDay.get(cairoDay(payment.paidAt));
    if (entry === undefined) continue;

    entry.joined += 1;
    entry.amountCents += payment.amountCents;
    entry.emails.push(payment.user.email);
  }

  return {
    now: now.toISOString(),
    today: cairoDay(now),
    month: { year, month, days: [...byDay.values()] },
    takenCents,
    joined: paid.length,
    currency: offer.currency,
    offer: {
      isRunning: offer.offerIsRunning,
      seatsLeft: offer.seatsLeft,
      seatsTotal: offer.seatsTotal,
      priceCents: offer.priceCents,
      fullPriceCents: offer.fullPriceCents,
    },
    waiting,
  };
}

/**
 * The "waiting for you" list, counted rather than listed.
 *
 * Counts, because each line opens the page that has the detail on it: a
 * number is what the line needs, and shipping the rows as well would be two
 * copies of the same thing, the second one stale the moment it is read.
 */
async function whatIsWaiting(): Promise<OverviewWaiting> {
  const course = await prisma.course.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true, isPublished: true, priceCents: true },
  });

  const [transfers, lessonsWithoutVideo, modulesWithoutTitle, settings, flagged] = await Promise.all([
    prisma.payment.count({
      where: { provider: PaymentProvider.INSTAPAY, status: PaymentStatus.PENDING },
    }),
    course === null
      ? Promise.resolve(0)
      : prisma.lesson.count({
          where: {
            module: { courseId: course.id },
            isPublished: true,
            // A lesson is watchable only once its video is READY: no asset
            // at all and an asset still being prepared are both "no video
            // a student could watch", which is what this line is about.
            OR: [{ videoAssetId: null }, { videoAsset: { status: { not: AssetStatus.READY } } }],
          },
        }),
    course === null
      ? Promise.resolve(0)
      : prisma.module.count({ where: { courseId: course.id, title: "" } }),
    prisma.siteSettings.findFirst({ select: { whatsappNumber: true } }),
    allFlaggedIds(),
  ]);

  const whatsapp = settings?.whatsappNumber ?? null;

  return {
    transfers,
    lessonsWithoutVideo,
    modulesWithoutTitle,
    noWhatsappNumber: whatsapp === null || whatsapp.trim() === "",
    noPrice: course === null || course.priceCents <= 0,
    courseUnpublished: course === null || !course.isPublished,
    flaggedStudents: await countFlaggedStudents(flagged),
  };
}

/**
 * How many of the flagged ids are students who still exist.
 *
 * `allFlaggedIds` already restricts itself to students, so this is a count
 * rather than a second opinion — but it is the same count the students page
 * shows beside its "أجهزة كتير" tab, and the two must never disagree.
 */
async function countFlaggedStudents(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  return prisma.user.count({ where: { id: { in: ids }, role: Role.STUDENT } });
}
