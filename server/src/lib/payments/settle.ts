/**
 * ═══════════════════════════════════════════════════════════════════════════
 *   THE ONE PLACE A PAYMENT BECOMES PAID AND A COURSE OPENS.
 *
 *   The webhook calls it. The return page's check with the provider calls
 *   it. The owner approving a transfer calls it. Nothing else may turn a
 *   Payment to PAID or create an Enrollment from one, and nothing else may
 *   be taught to.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * **The course opens only when the server has proved the money itself.**
 * Nothing a browser said, no return address and no query string reaches this
 * function: every caller has either verified a signature, asked the provider
 * directly, or is the owner looking at his own bank.
 *
 * **One transaction.** The payment turning PAID, the enrolment appearing, the
 * hold being released and the webhook event being recorded are one write.
 * There is no window in which the money is taken and the course is not open,
 * and none in which an enrolment exists for a payment that is still pending.
 *
 * **Calling it twice changes nothing.** This is not a nicety: XPay retries a
 * delivery thirteen times over three days, does not promise order, and the
 * return page may ask at the same moment. The row is locked, the state is
 * re-read inside the lock, and a payment that is already PAID returns what
 * happened the first time without writing anything.
 *
 * **It never sends an email.** It returns what happened and the caller sends
 * the message afterwards, outside the transaction — because an email is slow,
 * can fail, and must never be able to roll back money that was taken. See
 * `outcome` below, which is what the caller sends on.
 */

import {
  EnrollmentSource,
  PaymentProvider,
  PaymentStatus,
  Prisma,
  UserStatus,
} from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { writeAuditLog, type RequestOrigin } from "../audit.js";

/**
 * Why the owner is being asked to look at a payment.
 *
 * None of these refuses the money or shuts the course: the money arrived, and
 * pretending otherwise helps nobody. Each is a fact recorded on the row for
 * the dashboard to show.
 */
export type ReviewReason =
  /** It settled after its hold had already gone back to the pool. */
  | "paid_after_hold_expired"
  /** This student was already enrolled. Possibly paid twice. */
  | "already_enrolled"
  /** The money is real and the student is suspended. */
  | "suspended_student";

/** What settling did, so the caller knows which message to send. */
export type SettleOutcome =
  /** It was already PAID before this call. Nothing was written. */
  | { kind: "already_settled"; paymentId: string }
  /** This exact delivery has been acted on before. Nothing was written. */
  | { kind: "duplicate_event"; paymentId: string; eventId: string }
  /** The course opened. The receipt goes out. */
  | { kind: "opened"; paymentId: string; userId: string; review: ReviewReason | null }
  /**
   * The money is recorded and the course did **not** open: the student is
   * suspended, or was enrolled already. No receipt; the owner is told.
   */
  | { kind: "recorded"; paymentId: string; userId: string; review: ReviewReason }
  /** There is no such payment. */
  | { kind: "unknown_payment"; paymentId: string };

export type SettleInput = {
  paymentId: string;
  /** When the provider says the money was taken. */
  paidAt: Date;
  /** Who or what proved it, for the audit row. */
  by:
    | { kind: "webhook"; eventId: string; eventType: string }
    | { kind: "provider_check" }
    | { kind: "owner"; actorId: string; origin: RequestOrigin };
  /** The provider's id for the charge, when there is one. */
  providerRef?: string | undefined;
  /** The untouched provider payload, for a dispute. Never logged. */
  rawPayload?: Prisma.InputJsonValue | undefined;
  /**
   * The webhook delivery to record in the same transaction as the effect.
   *
   * This is what makes acting on a delivery exactly once possible. Written
   * here rather than by the caller because "record the event" and "open the
   * course" have to be one write or the other is a lie: a crash between them
   * either opens a course nobody can prove was paid for, or refuses a retry
   * that never took effect.
   */
  event?:
    | { id: string; provider: string; type: string; livemode: boolean }
    | undefined;
};

/** The source to record on the enrolment, from the payment's provider. */
function sourceOf(provider: PaymentProvider): EnrollmentSource {
  if (provider === PaymentProvider.XPAY) return EnrollmentSource.CARD;
  if (provider === PaymentProvider.INSTAPAY) return EnrollmentSource.INSTAPAY;
  return EnrollmentSource.MANUAL;
}

export async function settlePayment(input: SettleInput): Promise<SettleOutcome> {
  const outcome = await prisma.$transaction(async (tx) => {
    /*
     * The row, locked, before anything is read about it.
     *
     * Two deliveries of the same event, or a delivery and the return page's
     * check, arrive together often enough that this is the ordinary case
     * rather than the unlucky one. Without the lock both read PENDING, both
     * write PAID, and both create an enrolment — and the second fails on the
     * unique index at best, or doubles a coupon's use at worst.
     */
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Payment" WHERE "id" = ${input.paymentId} FOR UPDATE
    `;
    if (locked.length === 0) {
      return { kind: "unknown_payment", paymentId: input.paymentId } as const;
    }

    const payment = await tx.payment.findUniqueOrThrow({
      where: { id: input.paymentId },
      select: {
        id: true,
        userId: true,
        courseId: true,
        provider: true,
        status: true,
        amountCents: true,
        couponId: true,
        holdsUntil: true,
        user: { select: { status: true } },
      },
    });

    /*
     * Have we acted on this exact delivery before?
     *
     * Asked inside the payment's lock, which is what makes the answer worth
     * having: two deliveries of one event cannot both pass this point,
     * because the second waits here for the first to commit and then sees
     * its row. The primary key underneath is still the guarantee — this is
     * the check that turns a race into an ordinary answer instead of a
     * constraint violation and a 500 that XPay would retry for three days.
     *
     * Recorded in this same transaction as the effect below, so a crash
     * between them is impossible: either the delivery is remembered and the
     * course is open, or neither happened and the retry does it properly.
     */
    if (input.event) {
      const seen = await tx.webhookEvent.findUnique({
        where: { id: input.event.id },
        select: { id: true },
      });
      if (seen !== null) {
        return {
          kind: "duplicate_event",
          paymentId: payment.id,
          eventId: input.event.id,
        } as const;
      }

      await tx.webhookEvent.create({
        data: {
          id: input.event.id,
          provider: input.event.provider,
          type: input.event.type,
          livemode: input.event.livemode,
          paymentId: payment.id,
        },
      });
    }

    if (payment.status === PaymentStatus.PAID) {
      return { kind: "already_settled", paymentId: payment.id } as const;
    }

    /*
     * A refunded payment is not settled by a late event.
     *
     * XPay does not promise order, so `async_payment_succeeded` can arrive
     * after a refund has already been processed. Re-opening the course
     * because an older event turned up last is exactly the bug this guard
     * exists for. Nor is a transfer the owner has already closed.
     *
     * A **card** attempt we had let go of is the opposite case. We let go
     * because XPay was asked to end the session; if the money came through
     * regardless then it really was taken, and answering "already settled"
     * would keep a student's money, give him nothing, and tell nobody. It
     * settles, and the owner is shown it.
     */
    const letGo =
      payment.status === PaymentStatus.CANCELLED && payment.provider === PaymentProvider.XPAY;
    if (
      payment.status === PaymentStatus.REFUNDED ||
      (payment.status === PaymentStatus.CANCELLED && !letGo)
    ) {
      return { kind: "already_settled", paymentId: payment.id } as const;
    }

    const expired =
      letGo || (payment.holdsUntil !== null && payment.holdsUntil.getTime() < Date.now());

    const existing = await tx.enrollment.findUnique({
      where: { userId_courseId: { userId: payment.userId, courseId: payment.courseId } },
      select: { id: true, revokedAt: true, paymentId: true },
    });

    const alreadyEnrolled = existing !== null && existing.revokedAt === null;
    const suspended = payment.user.status === UserStatus.SUSPENDED;

    /*
     * Which of the three facts the owner is told about.
     *
     * Suspension first, then a double payment, then a hold that ran out —
     * most serious first, because the row carries one reason and the owner
     * should see the one that most needs him. The hold expiring is the
     * mildest: the money is good and the price is the one we stored, so the
     * course opens at it and he is simply told the offer had run out.
     */
    const review: ReviewReason | null = suspended
      ? "suspended_student"
      : alreadyEnrolled
        ? "already_enrolled"
        : expired
          ? "paid_after_hold_expired"
          : null;

    await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentStatus.PAID,
        paidAt: input.paidAt,
        // The hold is over either way: the money is in, so the place is
        // taken by the payment itself and no longer by a reservation.
        holdsUntil: null,
        ...(review === null ? {} : { needsReview: review }),
        ...(input.providerRef === undefined ? {} : { providerRef: input.providerRef }),
        ...(input.rawPayload === undefined ? {} : { rawPayload: input.rawPayload }),
      },
    });

    /*
     * A suspended student keeps his suspension and gets no enrolment.
     *
     * The money is recorded — it was taken, and the row has to say so — but
     * an enrolment would mean "this person may watch the course", which is
     * the opposite of what suspending him decided. The owner is told and
     * can lift the suspension, which gives him access through the door that
     * already exists.
     */
    if (suspended) {
      return {
        kind: "recorded",
        paymentId: payment.id,
        userId: payment.userId,
        review: "suspended_student",
      } as const;
    }

    /*
     * Already enrolled: one enrolment, not two.
     *
     * The payment stands and is flagged, because somebody may have paid
     * twice and that is the owner's to refund. The existing enrolment is
     * left exactly as it is — repointing it at this payment would rewrite
     * the record of what actually bought the course.
     */
    if (alreadyEnrolled) {
      return {
        kind: "recorded",
        paymentId: payment.id,
        userId: payment.userId,
        review: "already_enrolled",
      } as const;
    }

    /*
     * A transfer he asked about and then paid by card instead.
     *
     * Closed, as it is when the owner gives access by hand: left standing it
     * would sit in the owner's list as something to approve, for a student
     * who already has the course.
     */
    await tx.payment.updateMany({
      where: {
        userId: payment.userId,
        courseId: payment.courseId,
        id: { not: payment.id },
        provider: PaymentProvider.INSTAPAY,
        status: PaymentStatus.PENDING,
      },
      data: { status: PaymentStatus.CANCELLED, holdsUntil: null },
    });

    if (existing === null) {
      await tx.enrollment.create({
        data: {
          userId: payment.userId,
          courseId: payment.courseId,
          paymentId: payment.id,
          source: sourceOf(payment.provider),
        },
      });
    } else {
      // Revoked before, and now paid for again: the same row comes back,
      // pointed at the payment that bought it this time.
      await tx.enrollment.update({
        where: { id: existing.id },
        data: {
          revokedAt: null,
          revokeReason: null,
          grantedAt: new Date(),
          paymentId: payment.id,
          source: sourceOf(payment.provider),
        },
      });
    }

    return {
      kind: "opened",
      paymentId: payment.id,
      userId: payment.userId,
      review,
    } as const;
  });

  /*
   * The audit row, after the transaction.
   *
   * Outside on purpose: `writeAuditLog` swallows its own failures, and a
   * logging failure inside the transaction would roll back a payment that
   * really was taken. Losing a log line is bad; losing the money is worse.
   */
  if (outcome.kind === "opened" || outcome.kind === "recorded") {
    await writeAuditLog({
      action: outcome.kind === "opened" ? "payment.settled" : "payment.recorded",
      targetType: "Payment",
      targetId: outcome.paymentId,
      ...(input.by.kind === "owner" ? { actorId: input.by.actorId } : {}),
      meta: {
        by: input.by.kind,
        ...(input.by.kind === "webhook"
          ? { eventId: input.by.eventId, eventType: input.by.eventType }
          : {}),
        ...(outcome.review === null ? {} : { review: outcome.review }),
      },
      origin: input.by.kind === "owner" ? input.by.origin : {},
    });
  }

  return outcome;
}
