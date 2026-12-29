/**
 * What to do with a delivery from XPay.
 *
 * The order of the checks below is the whole design, and it is the order
 * XPay's documentation sets out: signature and age, then our world against
 * theirs, then the event, then the payment, then the money. Each one assumes
 * every check before it has passed, so none of them may be moved.
 *
 * **Answering the right status matters as much as deciding the right thing.**
 * XPay retries a non-2xx thirteen times over three days and then disables the
 * endpoint. So:
 *
 * - A bad signature is 400 and nothing stored. It is not ours; retrying it
 *   would change nothing.
 * - An event we do not use, or one about a payment we cannot find, is 200.
 *   It is a real event and we have genuinely finished with it.
 * - A failure of *ours* — the database is down, a bug — is 500, because a
 *   retry is exactly what we want.
 *
 * Getting that backwards is how an endpoint ends up disabled with real
 * payments sitting unsettled behind it.
 */

import { PaymentProvider, PaymentStatus } from "@prisma/client";
import { env } from "../../../config/env.js";
import { prisma } from "../../../config/prisma.js";
import { writeAuditLog } from "../../../lib/audit.js";
import { settlePayment, type SettleOutcome } from "../../../lib/payments/settle.js";
import { verifySignature } from "../../../lib/payments/xpay/signature.js";

/** How the route should answer, and what the caller should do next. */
export type WebhookResult = {
  status: 200 | 400;
  /** What happened, for the log line. Never a body, a key or a signature. */
  note: string;
  /** Set when a payment settled, so the caller can send the email after. */
  settled?: SettleOutcome | undefined;
  /** Which event, for the log line. */
  eventId?: string | undefined;
};

const USED_EVENTS = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
  "charge.refunded",
]);

type Envelope = {
  id: string;
  type: string;
  livemode: boolean;
  object: Record<string, unknown>;
};

/**
 * Reads the envelope, which is snake_case while the object inside it is not.
 *
 * That mixture is what XPay's documentation shows — `livemode` and
 * `api_version` at the top, `paymentStatus` and `amountTotal` within — and
 * writing it down here is cheaper than being surprised by it later.
 */
function readEnvelope(body: unknown): Envelope | null {
  if (typeof body !== "object" || body === null) return null;
  const raw = body as Record<string, unknown>;

  const id = raw["id"];
  const type = raw["type"];
  const data = raw["data"];
  if (typeof id !== "string" || typeof type !== "string") return null;
  if (typeof data !== "object" || data === null) return null;

  const object = (data as Record<string, unknown>)["object"];
  if (typeof object !== "object" || object === null) return null;

  return {
    id,
    type,
    livemode: raw["livemode"] === true,
    object: object as Record<string, unknown>,
  };
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export type WebhookInput = {
  signature: string | undefined;
  /** The raw bytes, exactly as they arrived. */
  body: Buffer;
};

export async function handleXpayWebhook(input: WebhookInput): Promise<WebhookResult> {
  const secret = env.XPAY_WEBHOOK_SECRET;
  if (secret === undefined) {
    // Nothing is configured, so nothing can be verified, so nothing is
    // trusted. 400 rather than 500: a retry would fare no better.
    return { status: 400, note: "card payment is not configured" };
  }

  /* 1. The signature and its age. Before the body is parsed at all. */
  const signed = verifySignature({ header: input.signature, body: input.body, secret });
  if (!signed.ok) {
    return { status: 400, note: `signature ${signed.refusal}` };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(input.body.toString("utf8"));
  } catch {
    return { status: 400, note: "body is not JSON" };
  }

  const event = readEnvelope(parsed);
  if (event === null) return { status: 400, note: "not an event envelope" };

  /*
   * 2. Their world against ours.
   *
   * A live event reaching a test server, or a test event reaching a live
   * one, means two environments are crossed — a test endpoint pointed at
   * production, most likely. Acting on it would open the course for a
   * payment that never happened, or ignore one that did. 200, because
   * retrying it will not fix the configuration.
   */
  const weAreLive = env.XPAY_SECRET_KEY?.startsWith("sk_live_") === true;
  if (event.livemode !== weAreLive) {
    return {
      status: 200,
      eventId: event.id,
      note: `ignored: livemode ${String(event.livemode)} against our ${String(weAreLive)}`,
    };
  }

  /* 3. An event we do not act on. Real, and finished with. */
  if (!USED_EVENTS.has(event.type)) {
    return { status: 200, eventId: event.id, note: `ignored: ${event.type}` };
  }

  if (event.type === "charge.refunded") {
    return refund(event);
  }

  /*
   * 4. Our payment, found by the session id **and** the metadata agreeing.
   *
   * Both, not either. The session id is what we stored; the metadata is what
   * we asked XPay to carry. Requiring them to name the same payment means a
   * session id guessed or replayed from elsewhere cannot settle a payment of
   * ours, and a metadata field tampered with cannot either.
   */
  const sessionId = asString(event.object["id"]);
  if (sessionId === null) {
    return { status: 200, eventId: event.id, note: "event carries no session id" };
  }

  const metadata = event.object["metadata"];
  const claimedPaymentId =
    typeof metadata === "object" && metadata !== null && !Array.isArray(metadata)
      ? asString((metadata as Record<string, unknown>)["paymentId"])
      : null;

  const payment = await prisma.payment.findUnique({
    where: { sessionId },
    select: {
      id: true,
      amountCents: true,
      currency: true,
      status: true,
      provider: true,
      userId: true,
    },
  });

  if (payment === null) {
    return { status: 200, eventId: event.id, note: "no payment for this session" };
  }
  if (claimedPaymentId === null || claimedPaymentId !== payment.id) {
    // The two do not agree. Never settled, and the owner is told, because
    // the only innocent explanation is that XPay changed something.
    await flag(payment.id, "metadata_mismatch");
    return { status: 200, eventId: event.id, note: "session and metadata disagree" };
  }
  if (payment.provider !== PaymentProvider.XPAY) {
    return { status: 200, eventId: event.id, note: "not a card payment" };
  }

  /*
   * 5. A failure or an expiry.
   *
   * Never undoes PAID — the guard is here as well as in `settlePayment`,
   * because order is not promised and this is the event most likely to
   * arrive late. A pending attempt is released: the student did not pay, so
   * the place goes back.
   */
  if (
    event.type === "checkout.session.async_payment_failed" ||
    event.type === "checkout.session.expired"
  ) {
    if (payment.status === PaymentStatus.PAID) {
      return { status: 200, eventId: event.id, note: "late failure, already paid" };
    }
    await recordAndRelease(payment.id, event, event.type === "checkout.session.expired");
    return { status: 200, eventId: event.id, note: `released: ${event.type}` };
  }

  /*
   * 6. `paymentStatus`, not `status`.
   *
   * XPay's documentation is explicit that `status: "complete"` does not mean
   * paid, and that Fawry arrives complete-and-unpaid first and paid later
   * on a second event. So a completed-but-unpaid delivery is a real event we
   * are simply not finished with: nothing changes, 200, and the second
   * event does the work.
   */
  const paymentStatus = asString(event.object["paymentStatus"]);
  if (paymentStatus !== "paid") {
    return {
      status: 200,
      eventId: event.id,
      note: `not paid yet: ${paymentStatus ?? "unknown"}`,
    };
  }

  /*
   * 7. The money is the money we asked for.
   *
   * A different amount or currency never opens the course, whichever way it
   * differs: more is as wrong as less, because it means the session being
   * reported is not the one we created. Flagged for the owner, who has the
   * money and can decide, and 200 — there is nothing to retry.
   */
  const amountTotal = event.object["amountTotal"];
  const currency = asString(event.object["currency"]);
  if (
    typeof amountTotal !== "number" ||
    amountTotal !== payment.amountCents ||
    currency === null ||
    currency.toUpperCase() !== payment.currency.toUpperCase()
  ) {
    await flag(payment.id, "amount_mismatch");
    return { status: 200, eventId: event.id, note: "amount or currency differs" };
  }

  const settled = await settlePayment({
    paymentId: payment.id,
    paidAt: new Date(),
    by: { kind: "webhook", eventId: event.id, eventType: event.type },
    providerRef: asString(event.object["paymentIntentId"]) ?? undefined,
    event: {
      id: event.id,
      provider: "xpay",
      type: event.type,
      livemode: event.livemode,
    },
  });

  return { status: 200, eventId: event.id, note: `settled: ${settled.kind}`, settled };
}

/** Marks a payment for the owner without changing anything else about it. */
async function flag(paymentId: string, reason: string): Promise<void> {
  await prisma.payment.update({
    where: { id: paymentId },
    data: { needsReview: reason },
  });
  await writeAuditLog({
    action: "payment.flagged",
    targetType: "Payment",
    targetId: paymentId,
    meta: { reason },
    origin: {},
  });
}

/** A failed or expired attempt: the place and the coupon use go back. */
async function recordAndRelease(
  paymentId: string,
  event: Envelope,
  expired: boolean,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const seen = await tx.webhookEvent.findUnique({
      where: { id: event.id },
      select: { id: true },
    });
    if (seen !== null) return;

    await tx.webhookEvent.create({
      data: {
        id: event.id,
        provider: "xpay",
        type: event.type,
        livemode: event.livemode,
        paymentId,
      },
    });

    // Only a payment still pending: a `WHERE status = PENDING` rather than a
    // read-then-write, so a settle committing between the two cannot be
    // overwritten by this.
    await tx.payment.updateMany({
      where: { id: paymentId, status: PaymentStatus.PENDING },
      data: {
        status: expired ? PaymentStatus.CANCELLED : PaymentStatus.FAILED,
        holdsUntil: null,
      },
    });
  });
}

/**
 * A refund, made in XPay's dashboard rather than ours.
 *
 * `data.object` on this event is the **Charge**, not the Refund, and the
 * charge carries `amountRefunded` against its own amount. XPay documents no
 * full-or-partial flag, so the comparison is the test: everything back means
 * the sale is undone, part of it back means the student keeps the course and
 * the owner has a note of it.
 */
async function refund(event: Envelope): Promise<WebhookResult> {
  const amountRefunded = event.object["amountRefunded"];
  const amount = event.object["amount"];
  const paymentIntentId = asString(event.object["paymentIntentId"]);

  if (typeof amountRefunded !== "number" || typeof amount !== "number") {
    return { status: 200, eventId: event.id, note: "refund without amounts" };
  }
  if (paymentIntentId === null) {
    return { status: 200, eventId: event.id, note: "refund without a payment intent" };
  }

  const payment = await prisma.payment.findUnique({
    where: { providerRef: paymentIntentId },
    select: { id: true, userId: true, courseId: true, status: true },
  });
  if (payment === null) {
    return { status: 200, eventId: event.id, note: "no payment for this refund" };
  }

  const full = amountRefunded >= amount;

  await prisma.$transaction(async (tx) => {
    const seen = await tx.webhookEvent.findUnique({
      where: { id: event.id },
      select: { id: true },
    });
    if (seen !== null) return;

    await tx.webhookEvent.create({
      data: {
        id: event.id,
        provider: "xpay",
        type: event.type,
        livemode: event.livemode,
        paymentId: payment.id,
      },
    });

    if (full) {
      /*
       * The sale is undone: the status goes back, access goes, and because
       * `seatsTaken` and `couponUses` count PAID payments with a live
       * enrolment, both the place and the coupon use come back by
       * themselves. Nothing has to be decremented, so nothing can drift.
       */
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.REFUNDED },
      });
      await tx.enrollment.updateMany({
        where: { userId: payment.userId, courseId: payment.courseId, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: "Refunded" },
      });
    } else {
      // Part of it back. The student keeps the course; the owner gets a note.
      await tx.payment.update({
        where: { id: payment.id },
        data: { needsReview: "partial_refund" },
      });
    }
  });

  await writeAuditLog({
    action: full ? "payment.refunded" : "payment.partly_refunded",
    targetType: "Payment",
    targetId: payment.id,
    meta: { amountRefunded, amount, eventId: event.id },
    origin: {},
  });

  return {
    status: 200,
    eventId: event.id,
    note: full ? "refunded in full, access removed" : "partly refunded",
  };
}
