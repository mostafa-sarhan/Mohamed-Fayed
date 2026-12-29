/**
 * The payments list. This file only reads; the owner's two decisions about a
 * transfer on it are in `payment-review.ts`.
 *
 * The same information the Overview strip draws, as a list: who paid, how
 * much, how, with what coupon, under what reference, when, and where it got
 * to.
 *
 * The query count is fixed, as it is on the students list: one page of rows,
 * one count for the view, four for the tabs, one for the month. Twenty-five
 * payments cost what one costs.
 */

import { Prisma, PaymentStatus } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { displayName } from "../../../../lib/display-name.js";
import {
  PAYMENTS_PAGE_SIZE,
  PAYMENT_TABS,
  type PaymentListQuery,
  type PaymentTab,
} from "../../schemas/overview.schema.js";
import {
  cairoMonth,
  startOfCairoDay,
  startOfNextCairoMonth,
} from "../../../../lib/time/cairo.js";

export type PaymentRow = {
  id: string;
  /** The student, so their email can open them. */
  studentId: string;
  name: string;
  email: string;
  amountCents: number;
  currency: string;
  provider: "XPAY" | "INSTAPAY" | "MANUAL";
  /** The code that was used, or null. Not the discount: the page shows neither. */
  couponCode: string | null;
  /** The short number the student has and quotes on WhatsApp. */
  orderNumber: number;
  /** The provider's own reference, for matching against a statement. */
  reference: string | null;
  /** When it happened: when it was paid if it was, otherwise when it started. */
  at: string;
  status: PaymentStatus;
};

export type PaymentListResult = {
  payments: PaymentRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<PaymentTab, number>;
  /** The line under the heading: this month, in Cairo. */
  month: { takenCents: number; count: number; currency: string };
};

/**
 * Which statuses a tab holds.
 *
 * Every payment is in exactly one tab, so the four counts add up to the
 * total. `failed` is everything that ended without the money being kept:
 * refused, cancelled, and refunded. A refund did complete, and putting it
 * under "paid" would say the money is still there.
 */
const TAB_STATUSES: Record<Exclude<PaymentTab, "all">, PaymentStatus[]> = {
  pending: [PaymentStatus.PENDING],
  paid: [PaymentStatus.PAID],
  failed: [PaymentStatus.FAILED, PaymentStatus.CANCELLED, PaymentStatus.REFUNDED],
};

function tabWhere(tab: PaymentTab): Prisma.PaymentWhereInput {
  return tab === "all" ? {} : { status: { in: TAB_STATUSES[tab] } };
}

/**
 * What the search box matches.
 *
 * An email, an order number or a provider's reference, and nothing else. A name is not offered:
 * the column is an email, and a search that quietly matched something the
 * owner cannot see on the page reads as a bug rather than a feature.
 */
function searchWhere(q: string | undefined): Prisma.PaymentWhereInput {
  if (q === undefined || q === "") return {};
  return {
    OR: [
      { user: { email: { contains: q, mode: Prisma.QueryMode.insensitive } } },
      { providerRef: { contains: q, mode: Prisma.QueryMode.insensitive } },
      // Whole, never part of one: 100 is not order 1001. Nine digits is as
      // many as the column can hold without overflowing.
      ...(/^#?\d{1,9}$/u.test(q) ? [{ orderNumber: Number(q.replace("#", "")) }] : []),
    ],
  };
}

export async function listPayments(
  query: PaymentListQuery,
  now: Date = new Date(),
): Promise<PaymentListResult> {
  const { tab, q, page } = query;
  const search = searchWhere(q);
  const where: Prisma.PaymentWhereInput = { ...tabWhere(tab), ...search };

  const { year, month } = cairoMonth(now);
  const from = startOfCairoDay(year, month, 1);
  const until = startOfNextCairoMonth(year, month);

  const [rows, total, counts, thisMonth] = await Promise.all([
    prisma.payment.findMany({
      where,
      // Newest first, and `id` after it so two payments recorded in the same
      // millisecond always come back in the same order — without it a row
      // can appear on two pages, or on neither.
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * PAYMENTS_PAGE_SIZE,
      take: PAYMENTS_PAGE_SIZE,
      select: {
        id: true,
        amountCents: true,
        currency: true,
        provider: true,
        providerRef: true,
        orderNumber: true,
        status: true,
        paidAt: true,
        createdAt: true,
        coupon: { select: { code: true } },
        user: { select: { id: true, email: true, name: true } },
      },
    }),
    prisma.payment.count({ where }),
    countTabs(search),
    prisma.payment.aggregate({
      where: { status: PaymentStatus.PAID, paidAt: { gte: from, lt: until } },
      _sum: { amountCents: true },
      _count: { _all: true },
    }),
  ]);

  const currency = rows[0]?.currency ?? "EGP";

  return {
    payments: rows.map((row) => ({
      id: row.id,
      studentId: row.user.id,
      name: displayName(row.user),
      email: row.user.email,
      amountCents: row.amountCents,
      currency: row.currency,
      provider: row.provider,
      couponCode: row.coupon?.code ?? null,
      orderNumber: row.orderNumber,
      reference: row.providerRef,
      at: (row.paidAt ?? row.createdAt).toISOString(),
      status: row.status,
    })),
    total,
    page,
    pageSize: PAYMENTS_PAGE_SIZE,
    counts,
    month: {
      takenCents: thisMonth._sum.amountCents ?? 0,
      count: thisMonth._count._all,
      currency,
    },
  };
}

/** The number beside every tab, under whatever is in the search box. */
async function countTabs(search: Prisma.PaymentWhereInput): Promise<Record<PaymentTab, number>> {
  const counted = await Promise.all(
    PAYMENT_TABS.map((tab) => prisma.payment.count({ where: { ...tabWhere(tab), ...search } })),
  );

  return Object.fromEntries(PAYMENT_TABS.map((tab, at) => [tab, counted[at] ?? 0])) as Record<
    PaymentTab,
    number
  >;
}
