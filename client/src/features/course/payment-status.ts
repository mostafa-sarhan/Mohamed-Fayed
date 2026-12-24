import { apiRequest } from "../../lib/api";

/** How a card attempt is going, as the server sees it. */
export type PaymentState = {
  state: "waiting" | "opened" | "failed" | "expired";
  orderNumber: number;
  amountCents: number;
  currency: string;
  /** ISO. Used to decide when to say "this is taking longer than usual". */
  startedAt: string;
};

/**
 * Asks our own server, never XPay, and never the address bar.
 *
 * XPay's documentation is blunt that the redirect back is not proof of
 * payment: it carries no parameters and happens whether or not the money was
 * taken. So this page believes exactly one thing — what our server says, and
 * our server only says it after proving the money itself.
 */
export function fetchPaymentState(
  sessionId: string,
  signal?: AbortSignal,
): Promise<PaymentState> {
  return apiRequest<PaymentState>(
    `/checkout/payment/${encodeURIComponent(sessionId)}`,
    signal ? { signal } : {},
  );
}

export function paymentHref(lang: string, sessionId: string): string {
  return `/${lang}/payment/${sessionId}`;
}
