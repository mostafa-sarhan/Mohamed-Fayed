import { adminRequest } from "./admin.api";

/**
 * Two pages: Overview, and Payments with the owner's two decisions on it.
 *
 * Both answer with everything the page draws and nothing it does not: the
 * dashboard never recomputes the money, the seats or the counts, because the
 * server has already decided them for the student-facing pages and two
 * answers to the same question is one answer too many.
 */

/** One day of the month, as the strip of blocks draws it. */
export type OverviewDay = {
  /** The Cairo calendar date, 2026-12-24. */
  day: string;
  joined: number;
  amountCents: number;
  emails: string[];
};

export type OverviewWaiting = {
  /** InstaPay transfers nobody has checked yet. */
  transfers: number;
  lessonsWithoutVideo: number;
  modulesWithoutTitle: number;
  noWhatsappNumber: boolean;
  noPrice: boolean;
  courseUnpublished: boolean;
  flaggedStudents: number;
};

export type Overview = {
  /** When the server made this answer. */
  now: string;
  /** Today, in Cairo, so the strip can mark it and grey what is to come. */
  today: string;
  month: { year: number; month: number; days: OverviewDay[] };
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

export function getOverview(signal?: AbortSignal): Promise<Overview> {
  return adminRequest<Overview>("/overview", signal ? { signal } : {});
}

/* -- payments -------------------------------------------------------------- */

export const PAYMENT_TABS = ["all", "pending", "paid", "failed"] as const;
export type PaymentTab = (typeof PAYMENT_TABS)[number];

export type PaymentStatus = "PENDING" | "PAID" | "FAILED" | "REFUNDED" | "CANCELLED";
export type PaymentProvider = "XPAY" | "INSTAPAY" | "MANUAL";

export type PaymentRow = {
  id: string;
  studentId: string;
  name: string;
  email: string;
  amountCents: number;
  currency: string;
  provider: PaymentProvider;
  couponCode: string | null;
  /** The short number the student quotes on WhatsApp. */
  orderNumber: number;
  reference: string | null;
  at: string;
  status: PaymentStatus;
};

export type PaymentList = {
  payments: PaymentRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<PaymentTab, number>;
  month: { takenCents: number; count: number; currency: string };
};

export type PaymentQuery = { tab: PaymentTab; q: string; page: number };

/** The query, as the address bar carries it. Defaults are left out of both. */
export function paymentSearchParams(query: PaymentQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.tab !== "all") params.set("tab", query.tab);
  if (query.q !== "") params.set("q", query.q);
  if (query.page !== 1) params.set("page", String(query.page));
  return params;
}

export function getPayments(query: PaymentQuery, signal?: AbortSignal): Promise<PaymentList> {
  const params = paymentSearchParams(query);
  const tail = params.size === 0 ? "" : `?${params.toString()}`;
  return adminRequest<PaymentList>(`/payments${tail}`, signal ? { signal } : {});
}

/** The money is in the account: the course opens and the student is told. */
export function approveTransfer(id: string): Promise<unknown> {
  return adminRequest(`/payments/${id}/approve`, { method: "POST", body: { reference: null } });
}

/** The money is not there. The reason goes to the student in an email. */
export function refuseTransfer(id: string, reason: string): Promise<unknown> {
  return adminRequest(`/payments/${id}/refuse`, { method: "POST", body: { reason } });
}
