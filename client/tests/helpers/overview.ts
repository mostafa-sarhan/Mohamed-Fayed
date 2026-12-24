import type { Overview, PaymentList } from "../../src/features/admin/overview.api";

/**
 * A quiet Overview, for a test that renders the dashboard's frame.
 *
 * `/admin` is the Overview page now, so every test that mounts the
 * dashboard at its own address — to look at the sidebar, the drawer, the
 * guard — also mounts a page that asks `GET /api/admin/overview` the moment
 * it appears. A test that stubs `fetch` for its own reasons has to answer
 * that route too, or the page it is not testing throws on a body that was
 * never meant for it.
 *
 * Nothing has happened in this month: no sales, no seats, nothing waiting.
 * A test about the frame should not have to think about what is inside it.
 */
export const QUIET_OVERVIEW: Overview = {
  now: "2026-12-24T10:00:00.000Z",
  today: "2026-12-24",
  month: {
    year: 2026,
    month: 12,
    days: Array.from({ length: 31 }, (_, at) => ({
      day: `2026-12-${String(at + 1).padStart(2, "0")}`,
      joined: 0,
      amountCents: 0,
      emails: [],
    })),
  },
  takenCents: 0,
  joined: 0,
  currency: "EGP",
  offer: {
    isRunning: false,
    seatsLeft: null,
    seatsTotal: null,
    priceCents: 250_000,
    fullPriceCents: 250_000,
  },
  waiting: { transfers: 0,
    lessonsWithoutVideo: 0,
    modulesWithoutTitle: 0,
    noWhatsappNumber: false,
    noPrice: false,
    courseUnpublished: false,
    flaggedStudents: 0,
  },
};

/** True for the Overview route, whatever query it carries. */
export function isOverview(url: string): boolean {
  return url.includes("/admin/overview");
}

/** An empty Payments list, for the same reason. */
export const QUIET_PAYMENTS: PaymentList = {
  payments: [],
  total: 0,
  page: 1,
  pageSize: 25,
  counts: { all: 0, pending: 0, paid: 0, failed: 0 },
  month: { takenCents: 0, count: 0, currency: "EGP" },
};

/** True for the Payments route, whatever query it carries. */
export function isPayments(url: string): boolean {
  return url.includes("/admin/payments");
}
