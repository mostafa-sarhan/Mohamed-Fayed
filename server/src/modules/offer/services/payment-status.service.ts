/**
 * What the return page is told, and the catching-up it can trigger.
 *
 * XPay's documentation is blunt that the redirect back is not proof of
 * payment — it carries no parameters and happens whether or not the money was
 * taken. So this service never believes the browser about anything. It reads
 * our own row, and when that row is still pending it may ask XPay directly
 * and settle through the same function the webhook uses.
 *
 * That last part is what makes a missed webhook survivable. If XPay's delivery
 * is lost, delayed, or refused because the endpoint was briefly down, the
 * student coming back to the page is itself enough to settle the payment —
 * through `settlePayment`, with the same guarantees, not through some second
 * path with its own idea of what paid means.
 */

import { PaymentProvider, PaymentStatus } from "@prisma/client";
import { prisma } from "../../../config/prisma.js";
import { afterResponse } from "../../../lib/after-response.js";
import { sendPaymentMail } from "../../../lib/payments/payment-mail.js";
import { settlePayment } from "../../../lib/payments/settle.js";
import { xpay } from "../../../lib/payments/xpay/client.js";
import { AppError } from "../../../utils/app-error.js";

/** What the page shows. Deliberately small. */
export type PaymentView = {
  /** waiting · opened · failed · expired */
  state: "waiting" | "opened" | "failed" | "expired";
  orderNumber: number;
  amountCents: number;
  currency: string;
  /** When the attempt was made, so the page can say "taking longer than usual". */
  startedAt: string;
};

function viewOf(payment: {
  status: PaymentStatus;
  orderNumber: number;
  amountCents: number;
  currency: string;
  createdAt: Date;
}): PaymentView {
  const state: PaymentView["state"] =
    payment.status === PaymentStatus.PAID
      ? "opened"
      : payment.status === PaymentStatus.PENDING
        ? "waiting"
        : payment.status === PaymentStatus.CANCELLED
          ? "expired"
          : "failed";

  return {
    state,
    orderNumber: payment.orderNumber,
    amountCents: payment.amountCents,
    currency: payment.currency,
    startedAt: payment.createdAt.toISOString(),
  };
}

/**
 * One student's own payment, by the session id XPay sent them back with.
 *
 * The owner is part of the query, not a comparison afterwards: asked this
 * way, another student's session id is simply not found, and the answer is
 * identical to the one for a session id that never existed. Fetching it and
 * then checking would mean a 403 that confirms the session is real, which is
 * a small thing to leak and an unnecessary one.
 */
export async function paymentForStudent(
  userId: string,
  sessionId: string,
): Promise<PaymentView> {
  const payment = await prisma.payment.findFirst({
    where: { sessionId, userId },
    select: {
      id: true,
      status: true,
      orderNumber: true,
      amountCents: true,
      currency: true,
      createdAt: true,
      provider: true,
    },
  });

  if (payment === null) {
    throw new AppError(404, "PAYMENT_NOT_FOUND", "There is no such payment.");
  }

  if (payment.status !== PaymentStatus.PENDING || payment.provider !== PaymentProvider.XPAY) {
    return viewOf(payment);
  }

  // Still pending: ask XPay itself rather than leaving the student watching a
  // spinner because a delivery went astray.
  await catchUp(sessionId);

  const again = await prisma.payment.findUniqueOrThrow({
    where: { id: payment.id },
    select: {
      status: true,
      orderNumber: true,
      amountCents: true,
      currency: true,
      createdAt: true,
    },
  });
  return viewOf(again);
}

/**
 * Asks XPay about one session and settles it if it is paid.
 *
 * Every check the webhook makes is made here too — the same amount, the same
 * currency, the same metadata agreement — because this is a second door into
 * the same room and a door with weaker locks is not a door, it is the way in.
 *
 * It never throws: the caller is a student's page, and XPay being slow or
 * down means "we do not know yet", which is what `waiting` already says.
 */
export async function catchUp(sessionId: string): Promise<void> {
  const payment = await prisma.payment.findUnique({
    where: { sessionId },
    select: { id: true, amountCents: true, currency: true, status: true },
  });
  if (payment === null || payment.status !== PaymentStatus.PENDING) return;

  let session;
  try {
    session = await xpay().getSession(sessionId);
  } catch {
    return;
  }

  if (session.paymentStatus !== "paid") {
    // Not paid, and XPay says the session is over: release the place.
    if (session.isExpired || session.status === "expired") {
      await prisma.payment.updateMany({
        where: { id: payment.id, status: PaymentStatus.PENDING },
        data: { status: PaymentStatus.CANCELLED, holdsUntil: null },
      });
    }
    return;
  }

  const claimed = session.metadata?.["paymentId"];
  if (typeof claimed !== "string" || claimed !== payment.id) return;
  if (session.amountTotal !== payment.amountCents) return;
  if ((session.currency ?? "").toUpperCase() !== payment.currency.toUpperCase()) return;

  const outcome = await settlePayment({
    paymentId: payment.id,
    paidAt: new Date(),
    by: { kind: "provider_check" },
    ...(session.paymentIntentId === null ? {} : { providerRef: session.paymentIntentId }),
  });

  /* Whoever settles it sends the receipt. The student comes back from XPay as
     fast as the delivery does, so this door is often the first one through,
     and the delivery then finds the payment settled and says nothing. */
  afterResponse("payment-receipt", () => sendPaymentMail(outcome));
}

/**
 * The transfer this student is waiting on, if there is one.
 *
 * The join page asks on every load, because "you have already told us" is
 * the one thing the page cannot work out for itself and the one thing it most
 * needs to say. Without it, somebody who sent the money yesterday comes back
 * to a page offering to sell them the course again, and the honest reading of
 * that is that their transfer went nowhere.
 *
 * Only a transfer, and only a pending one. A card attempt is not here: that
 * student is on XPay's page or on the return page, both of which know more
 * than this does.
 */
export async function waitingTransfer(
  userId: string,
): Promise<{ orderNumber: number; amountCents: number; currency: string } | null> {
  const payment = await prisma.payment.findFirst({
    where: {
      userId,
      provider: PaymentProvider.INSTAPAY,
      status: PaymentStatus.PENDING,
    },
    orderBy: { createdAt: "desc" },
    select: { orderNumber: true, amountCents: true, currency: true },
  });

  return payment;
}
