/**
 * The small job that catches what a missed webhook left behind.
 *
 * Almost always it finds nothing, and that is the point: it is the net under
 * the webhook and the return page, not a third way of settling a payment. Two
 * things need it:
 *
 * 1. **A payment that really was taken and that we were never told about.**
 *    XPay retries thirteen times over three days and then gives up, and it
 *    disables an endpoint that has never once succeeded. A student whose
 *    delivery landed in that window, and who closed the tab before the return
 *    page could ask, would otherwise have paid for a course that stays shut.
 * 2. **A hold on an attempt nobody finished.** It stops counting against the
 *    places by itself, because `seatsTaken` asks whether the hold has passed
 *    rather than trusting a flag — so nothing *has* to run for the places to
 *    come back. What does need doing is ending the session at XPay, so the
 *    abandoned page cannot be paid tomorrow against a place that has since
 *    gone to somebody else.
 *
 * Everything it does goes through `settlePayment` and `catchUp`, the same
 * functions the webhook and the return page use. It has no idea of its own
 * about what counts as paid.
 */

import { PaymentProvider, PaymentStatus } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { sendReceipt } from "./payment-mail.js";
import { catchUp } from "../../modules/offer/services/payment-status.service.js";
import { isCardProviderReady } from "./card-provider.js";
import { xpay } from "./xpay/client.js";

/**
 * How long after a hold ends before the attempt is tidied away.
 *
 * Not zero. A payment settling and its hold ending can be the same second —
 * the student pressed pay at the twenty-ninth minute — and a sweep that acted
 * the instant a hold lapsed would race the webhook that was about to settle
 * it. Five minutes is longer than any delivery takes and short enough that an
 * abandoned session is closed the same hour.
 */
const GRACE_MS = 5 * 60 * 1000;

/** How many to look at in one pass. A ceiling, not a target. */
const BATCH = 50;

export type SweepResult = { looked: number; settled: number; closed: number };

export async function sweepPendingPayments(): Promise<SweepResult> {
  if (!isCardProviderReady()) return { looked: 0, settled: 0, closed: 0 };

  const cutoff = new Date(Date.now() - GRACE_MS);

  const stale = await prisma.payment.findMany({
    where: {
      provider: PaymentProvider.XPAY,
      status: PaymentStatus.PENDING,
      sessionId: { not: null },
      holdsUntil: { lt: cutoff },
    },
    orderBy: { createdAt: "asc" },
    take: BATCH,
    select: { id: true, sessionId: true },
  });

  let settled = 0;
  let closed = 0;

  for (const payment of stale) {
    if (payment.sessionId === null) continue;

    /*
     * Ask first, close second.
     *
     * `catchUp` settles it if XPay says it was paid — which is the whole
     * reason this job exists. Expiring the session before asking would throw
     * away the answer we came for, and on a session that was genuinely paid
     * it would be throwing away the student's money.
     */
    try {
      await catchUp(payment.sessionId);
    } catch {
      // Unreachable or refused. Left for the next pass; nothing is lost,
      // because the hold has already stopped counting.
      //
      // `try` rather than `.catch()`, here and below: a client that throws
      // synchronously instead of rejecting would walk straight past a
      // `.catch()` on its return value and take the whole sweep down with it.
      continue;
    }

    const after = await prisma.payment.findUnique({
      where: { id: payment.id },
      select: { status: true },
    });

    if (after?.status === PaymentStatus.PAID) {
      settled += 1;
      // The receipt the missed webhook never sent.
      await sendReceipt(payment.id).catch(() => undefined);
      continue;
    }

    if (after?.status !== PaymentStatus.PENDING) continue;

    // Not paid, and past its grace. End it at XPay so it cannot be paid
    // later against a place that has gone, then mark it closed here.
    try {
      await xpay().expireSession(payment.sessionId);
    } catch {
      // Could not end it there, so it is not ended here either: a session we
      // have let go of but XPay still considers open is the one state worth
      // avoiding, because it can be paid against a place that has gone.
      continue;
    }

    const done = await prisma.payment.updateMany({
      // The status in the WHERE, so a settle that committed in the moment
      // between the read above and this write is not overwritten.
      where: { id: payment.id, status: PaymentStatus.PENDING },
      data: { status: PaymentStatus.CANCELLED, holdsUntil: null },
    });
    closed += done.count;
  }

  return { looked: stale.length, settled, closed };
}
