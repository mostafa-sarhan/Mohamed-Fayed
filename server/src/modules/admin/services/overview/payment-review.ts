/**
 * The owner's two decisions about a transfer that is waiting.
 *
 * **Open course** and **Did not arrive**, as the dashboard design calls them.
 * They are the whole of the InstaPay flow from the owner's side: a student
 * says they sent the money, the owner looks at his bank, and one of these two
 * follows.
 *
 * Both are written so that two tabs pressing together act once. That is not a
 * theoretical worry — the owner reviewing a queue on a phone and a laptop at
 * the same time is exactly how this gets used, and "approve" firing twice
 * must not mean two enrolments, two receipts, or an approval landing on a
 * transfer that was refused a second earlier.
 */

import { PaymentProvider, PaymentStatus } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { writeAuditLog, type RequestOrigin } from "../../../../lib/audit.js";
import {
  sendPaymentMail,
  sendTransferNotFound,
} from "../../../../lib/payments/payment-mail.js";
import { settlePayment } from "../../../../lib/payments/settle.js";
import { AppError } from "../../../../utils/app-error.js";

export type ReviewContext = { actorId: string; origin: RequestOrigin };

/** What the dashboard is told happened, so it can say so. */
export type ReviewResult = {
  status: PaymentStatus;
  /** True when this request is the one that did it, false when it was already done. */
  changed: boolean;
};

/**
 * One InstaPay reference, folded the way the existing grant folds it.
 *
 * The same shape as `students/access.ts` uses, and for the same reason: an
 * InstaPay reference and an XPay transaction id share the `providerRef`
 * column, so namespacing keeps a transfer called "AB12CD" from colliding
 * with — or blocking — a card charge of the same name.
 */
function normaliseReference(reference: string): string {
  const folded = reference
    .replace(/[\u0660-\u0669]/gu, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toUpperCase();
  return `instapay:${folded}`;
}

/** The waiting transfer, or a refusal that says which way it already went. */
async function theWaitingTransfer(paymentId: string) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: { id: true, status: true, provider: true, userId: true },
  });

  if (payment === null) {
    throw new AppError(404, "PAYMENT_NOT_FOUND", "There is no such payment.");
  }
  if (payment.provider !== PaymentProvider.INSTAPAY) {
    throw new AppError(
      409,
      "NOT_A_TRANSFER",
      "Only a transfer waiting for review can be opened or refused here.",
    );
  }
  return payment;
}

/**
 * **Open course** — the owner has found the money.
 *
 * Goes through `settlePayment`, like every other way a course opens. That is
 * the point of that function existing: approving a transfer is not a second
 * path with its own idea of what paid means, it is the same path with a
 * different thing proving the money — the owner's own eyes on his statement
 * instead of a signature from XPay.
 *
 * The stored price is honoured, whatever the offer has done since. A student
 * who paid the launch price two days ago paid it; the owner is told the offer
 * had filled up, and that is a note, not a reason to charge more.
 */
export async function approveTransfer(
  paymentId: string,
  reference: string | null,
  context: ReviewContext,
): Promise<ReviewResult> {
  const payment = await theWaitingTransfer(paymentId);

  if (payment.status === PaymentStatus.PAID) {
    // The other tab got there first. Not an error: the thing the owner
    // wanted is true.
    return { status: PaymentStatus.PAID, changed: false };
  }
  if (payment.status !== PaymentStatus.PENDING) {
    throw new AppError(
      409,
      "ALREADY_REVIEWED",
      "This transfer has already been dealt with. Refresh the page.",
    );
  }

  /*
   * The reference, if the owner typed one. Optional, and unique.
   *
   * Checked here so the message can name the problem, and guarded by the
   * unique index underneath so two tabs racing past this check meet the
   * index instead of each other.
   */
  if (reference !== null && reference.trim() !== "") {
    const providerRef = normaliseReference(reference);
    const clash = await prisma.payment.findFirst({
      where: { providerRef, id: { not: paymentId } },
      select: { id: true },
    });
    if (clash !== null) {
      throw new AppError(
        409,
        "REFERENCE_USED",
        "That transfer reference has already been recorded.",
      );
    }
    await prisma.payment.update({
      where: { id: paymentId },
      data: { providerRef, note: reference.trim() },
    });
  }

  const outcome = await settlePayment({
    paymentId,
    paidAt: new Date(),
    by: { kind: "owner", actorId: context.actorId, origin: context.origin },
  });

  if (outcome.kind === "already_settled" || outcome.kind === "duplicate_event") {
    return { status: PaymentStatus.PAID, changed: false };
  }
  if (outcome.kind === "unknown_payment") {
    throw new AppError(404, "PAYMENT_NOT_FOUND", "There is no such payment.");
  }

  // After the transaction, never inside it, and a failure here never undoes
  // the money. `sendPaymentMail` sends nothing for a `recorded` outcome,
  // which is right: a suspended student is not told the course is his.
  await sendPaymentMail(outcome);

  return { status: PaymentStatus.PAID, changed: true };
}

/**
 * **Did not arrive** — the owner cannot find the money.
 *
 * Needs a reason, which goes to the student in their own language, because
 * "we could not find it" with nothing after it leaves somebody who really did
 * send the money with no idea what to do next. The place and the coupon use
 * go back immediately: the hold is cleared here rather than left to lapse.
 *
 * The payment is kept as a FAILED row rather than deleted. A student
 * insisting they paid is a conversation the owner has to be able to have with
 * a record in front of him, and the order number is what they will both quote.
 */
export async function refuseTransfer(
  paymentId: string,
  reason: string,
  context: ReviewContext,
): Promise<ReviewResult> {
  const payment = await theWaitingTransfer(paymentId);

  if (payment.status === PaymentStatus.FAILED) {
    return { status: PaymentStatus.FAILED, changed: false };
  }
  if (payment.status !== PaymentStatus.PENDING) {
    throw new AppError(
      409,
      "ALREADY_REVIEWED",
      "This transfer has already been dealt with. Refresh the page.",
    );
  }

  /*
   * A conditional write, not a read-then-write.
   *
   * `updateMany` with the status in the WHERE means the database decides who
   * won: the second tab changes nothing and `count` comes back zero, which
   * is how this function knows not to send a second email.
   */
  const changed = await prisma.payment.updateMany({
    where: { id: paymentId, status: PaymentStatus.PENDING },
    data: {
      status: PaymentStatus.FAILED,
      holdsUntil: null,
      note: reason.trim(),
    },
  });

  if (changed.count === 0) {
    const now = await prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
      select: { status: true },
    });
    return { status: now.status, changed: false };
  }

  await writeAuditLog({
    action: "payment.transfer_refused",
    actorId: context.actorId,
    targetType: "Payment",
    targetId: paymentId,
    meta: { reason: reason.trim() },
    origin: context.origin,
  });

  await sendTransferNotFound(paymentId, reason);

  return { status: PaymentStatus.FAILED, changed: true };
}
