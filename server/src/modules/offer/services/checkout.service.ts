/**
 * Starting a payment: the card session, and the InstaPay request.
 *
 * Two things are true of everything here:
 *
 * 1. **The price is the server's.** `quoteFor` works it out from the coupon
 *    code and the database, at the moment of charging. No route in this file
 *    accepts an amount, and the schemas refuse one — see `checkout.schema.ts`.
 * 2. **Nothing here opens the course.** Starting a payment creates a PENDING
 *    row and a hold, and that is all. Only `settlePayment` ever turns one
 *    PAID, and only after the money has been proved.
 */

import { PaymentProvider, PaymentStatus, Prisma, UserStatus } from "@prisma/client";
import { env } from "../../../config/env.js";
import { prisma } from "../../../config/prisma.js";
import { writeAuditLog, type RequestOrigin } from "../../../lib/audit.js";
import { isCardProviderReady } from "../../../lib/payments/card-provider.js";
import { cardHoldUntil, instapayHoldUntil } from "../../../lib/payments/holds.js";
import { xpay, XpayError } from "../../../lib/payments/xpay/client.js";
import { AppError } from "../../../utils/app-error.js";
import { currentOffer, quoteFor } from "./offer.service.js";

/** The one course, for a checkout. */
async function theCourse(tx: Prisma.TransactionClient) {
  const course = await tx.course.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true, title: true, currency: true, isEnrollmentOpen: true },
  });
  if (course === null) throw new AppError(404, "COURSE_NOT_FOUND", "There is no course yet.");
  return course;
}

export type Buyer = {
  id: string;
  email: string;
  status: UserStatus;
  emailVerifiedAt: Date | null;
};

/**
 * The buyer, read fresh from the database.
 *
 * Read here rather than taken from the guard's context, which carries only
 * ids: a suspension or an email confirmation that happened a moment ago has
 * to count, and the one request where that matters is the one that takes
 * money.
 */
export async function buyerById(userId: string): Promise<Buyer> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, status: true, emailVerifiedAt: true },
  });
  if (user === null) throw new AppError(401, "UNAUTHENTICATED", "Sign in first.");
  return user;
}

/** The quote this attempt is for, settled by the server. */
export type AgreedPrice = {
  payCents: number;
  listPriceCents: number;
  discountCents: number;
  couponId: string | null;
  couponCode: string | null;
};

/**
 * Everything that must be true before a payment may be started.
 *
 * One function for both methods, because "may this person buy the course
 * right now" has exactly one answer and two routes that need it. The order is
 * deliberate: the cheapest and least revealing checks first, and the price
 * last, so a suspended student never learns what a coupon is worth.
 */
async function agreePrice(buyer: Buyer, code: string | null): Promise<AgreedPrice> {
  if (buyer.status === UserStatus.SUSPENDED) {
    throw new AppError(403, "ACCOUNT_SUSPENDED", "This account cannot buy the course.");
  }
  if (buyer.emailVerifiedAt === null) {
    throw new AppError(403, "EMAIL_NOT_VERIFIED", "Confirm your email address first.");
  }

  const offer = await currentOffer();
  if (!offer.isEnrollmentOpen) {
    throw new AppError(409, "ENROLLMENT_CLOSED", "The course is not open for enrolment.");
  }

  const enrolled = await prisma.enrollment.findFirst({
    where: { userId: buyer.id, revokedAt: null },
    select: { id: true },
  });
  if (enrolled !== null) {
    throw new AppError(409, "ALREADY_ENROLLED", "You already have this course.");
  }

  if (offer.seatsLeft !== null && offer.seatsLeft <= 0) {
    throw new AppError(409, "NO_SEATS_LEFT", "The launch places have all gone.");
  }

  const quote = await quoteFor(code);

  /*
   * Nothing is sold for less than a pound by accident.
   *
   * `payable` is false while the owner has not set a price, and a zero would
   * otherwise travel all the way to XPay as a session for nothing. A hundred
   * percent coupon is a free grant, which the owner gives from the dashboard
   * where it is recorded as one — not something a checkout should invent.
   */
  if (!quote.payable || quote.payCents <= 0) {
    throw new AppError(409, "NO_PRICE", "The course has no price set.");
  }

  /*
   * The code the student typed no longer works.
   *
   * They are not told "no" — they are told what the course costs now, and
   * agree to that before anything is created. The alternative is charging
   * them a price they never saw, which is the same bug as taking an amount
   * from the browser, pointing the other way.
   */
  if (code !== null && code.trim() !== "" && !quote.couponApplied) {
    throw new AppError(409, "COUPON_NO_LONGER_VALID", "That code no longer works.", {
      quote: {
        listPriceCents: quote.listPriceCents,
        discountCents: quote.discountCents,
        payCents: quote.payCents,
        couponApplied: false,
      },
    });
  }

  return {
    payCents: quote.payCents,
    listPriceCents: quote.listPriceCents,
    discountCents: quote.discountCents,
    couponId: quote.couponId,
    couponCode: quote.couponCode,
  };
}

/**
 * Takes the place and the coupon use, under a lock, and writes the row.
 *
 * The lock is the whole point, and a plain transaction is not enough:
 * Postgres READ COMMITTED lets two students both read "one place left" and
 * both insert, which leaves the course sold twice and one of them owed a
 * refund. The course row is locked first, so the second waits, re-counts,
 * and is refused.
 *
 * Locking the *course* rather than each student is what makes that work —
 * the thing being contended is the pool of places, not either student.
 */
async function holdAndCreate(args: {
  buyer: Buyer;
  price: AgreedPrice;
  provider: PaymentProvider;
  holdsUntil: Date;
  lang: "ar" | "en";
}): Promise<{ id: string; orderNumber: number; amountCents: number; currency: string }> {
  return prisma.$transaction(async (tx) => {
    const course = await theCourse(tx);

    await tx.$queryRaw`SELECT "id" FROM "Course" WHERE "id" = ${course.id} FOR UPDATE`;

    /*
     * Counted again, inside the lock.
     *
     * `agreePrice` already looked, and that look is worth having — it
     * refuses the common case cheaply and without waiting on a lock. This
     * is the one that decides: it is the only count that cannot be overtaken
     * between reading and writing.
     */
    const offer = await currentOffer();
    if (offer.seatsLeft !== null && offer.seatsLeft <= 0) {
      throw new AppError(409, "NO_SEATS_LEFT", "The launch places have all gone.");
    }

    if (args.price.couponId !== null) {
      const coupon = await tx.coupon.findUnique({
        where: { id: args.price.couponId },
        select: { maxUses: true },
      });
      if (coupon?.maxUses != null) {
        const used = await tx.payment.count({
          where: {
            couponId: args.price.couponId,
            OR: [
              { status: PaymentStatus.PAID },
              { status: PaymentStatus.PENDING, holdsUntil: { gt: new Date() } },
            ],
          },
        });
        if (used >= coupon.maxUses) {
          throw new AppError(409, "COUPON_NO_LONGER_VALID", "That code has just run out.");
        }
      }
    }

    const payment = await tx.payment.create({
      data: {
        userId: args.buyer.id,
        courseId: course.id,
        provider: args.provider,
        amountCents: args.price.payCents,
        currency: course.currency,
        status: PaymentStatus.PENDING,
        holdsUntil: args.holdsUntil,
        lang: args.lang,
        listPriceCents: args.price.listPriceCents,
        discountCents: args.price.discountCents,
        ...(args.price.couponId === null ? {} : { couponId: args.price.couponId }),
      },
      select: { id: true, orderNumber: true, amountCents: true, currency: true },
    });

    return payment;
  });
}

/* -- card ------------------------------------------------------------------ */

export type CardCheckout = {
  /** Where to send the browser. Always on XPay's own host, over https. */
  url: string;
  orderNumber: number;
};

/**
 * XPay's checkout host, which is the only place a student may be sent.
 *
 * Checked rather than trusted. `url` arrives in a provider's JSON answer, and
 * it is handed straight to a browser as a redirect — so if XPay were ever
 * compromised, or an answer were tampered with in transit, this field is the
 * one that turns that into our students landing on somebody else's payment
 * page wearing our name. A redirect we cannot vouch for is not sent at all.
 */
function checkoutUrlIsXpay(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  // The host itself, or a subdomain of it — never a name that merely ends
  // with it, which is why the dot is part of the suffix test.
  return parsed.hostname === "xpay.app" || parsed.hostname.endsWith(".xpay.app");
}

function siteUrl(): string {
  const url = env.PUBLIC_SITE_URL;
  if (url === undefined) {
    throw new AppError(503, "CARD_NOT_AVAILABLE", "Card payment is not available.");
  }
  return url.replace(/\/+$/u, "");
}

export async function startCardCheckout(
  buyer: Buyer,
  code: string | null,
  lang: "ar" | "en",
  origin: RequestOrigin,
): Promise<CardCheckout> {
  if (!isCardProviderReady()) {
    throw new AppError(503, "CARD_NOT_AVAILABLE", "Card payment is not available.");
  }

  const settings = await prisma.siteSettings.findFirst({ select: { isCardPaymentOn: true } });
  if (settings !== null && !settings.isCardPaymentOn) {
    // The owner's switch, obeyed by the server and not only by the page. A
    // page that stops drawing a button is a suggestion; this is the rule.
    throw new AppError(503, "CARD_NOT_AVAILABLE", "Card payment is not available.");
  }

  const price = await agreePrice(buyer, code);

  /*
   * One open attempt per student.
   *
   * Pressing the button twice is the ordinary thing a nervous person does,
   * and it must not make two sessions, two holds and two coupon uses. If the
   * attempt already standing is for the same money, they are sent back to
   * the same XPay page. If the price has moved underneath it, the old
   * session is expired *at XPay first* — so it cannot still be paid — and
   * only then released here.
   */
  const open = await prisma.payment.findFirst({
    where: {
      userId: buyer.id,
      provider: PaymentProvider.XPAY,
      status: PaymentStatus.PENDING,
      holdsUntil: { gt: new Date() },
      sessionId: { not: null },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, sessionId: true, amountCents: true, orderNumber: true, couponId: true },
  });

  if (open !== null && open.sessionId !== null) {
    const sameMoney = open.amountCents === price.payCents && open.couponId === price.couponId;

    if (sameMoney) {
      const session = await xpay().getSession(open.sessionId);
      if (
        !session.isExpired &&
        session.status === "open" &&
        session.url !== null &&
        checkoutUrlIsXpay(session.url)
      ) {
        return { url: session.url, orderNumber: open.orderNumber };
      }
    }

    // Either the money changed or XPay's session is gone. Expire it there
    // before releasing it here: the other order leaves a session that is
    // free of our books and can still be paid.
    try {
      await xpay().expireSession(open.sessionId);
    } catch {
      // Already expired, or XPay is unreachable. Releasing our hold is
      // still right: an expired session cannot be paid, and a session we
      // cannot reach must not keep a place from somebody who can pay.
      //
      // `try` rather than `.catch()` on the promise: a client that threw
      // synchronously would escape the latter entirely.
    }
    await prisma.payment.update({
      where: { id: open.id },
      data: { status: PaymentStatus.CANCELLED, holdsUntil: null },
    });
  }

  const payment = await holdAndCreate({
    buyer,
    price,
    provider: PaymentProvider.XPAY,
    holdsUntil: cardHoldUntil(),
    lang,
  });

  const site = siteUrl();

  let session;
  try {
    session = await xpay().createSession({
      amountCents: payment.amountCents,
      currency: payment.currency,
      productName: (await theCourse(prisma)).title,
      // XPay fills the token in with the session's own id.
      returnUrl: `${site}/${lang}/payment/{CHECKOUT_SESSION_ID}`,
      cancelUrl: `${site}/${lang}/payment/{CHECKOUT_SESSION_ID}?cancelled=1`,
      paymentId: payment.id,
      // The payment's own id: pressing twice in the same second reaches XPay
      // twice with one key and gets one session back, rather than two.
      idempotencyKey: `payment_${payment.id}`,
      locale: lang,
    });
  } catch (error) {
    // The hold goes back: there is no session to pay, so holding a place
    // against this row would keep it from somebody who can.
    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: PaymentStatus.FAILED, holdsUntil: null },
    });

    /*
     * An unreachable provider is the student's problem to see, not a 500.
     *
     * `XpayError` carries a status but is not an `AppError`, so the error
     * handler would answer 500 with "something went wrong" — which reads as
     * *our* bug and tells the page nothing it can act on. Turned into a
     * refusal the page understands: try again, or pay by transfer. The
     * provider's own message is deliberately not passed through; it can
     * echo the request, and the request carries the key.
     */
    if (error instanceof XpayError) {
      throw new AppError(
        502,
        "CARD_PROVIDER_UNREACHABLE",
        "The card provider could not be reached. Try again, or pay by transfer.",
      );
    }
    throw error;
  }

  if (session.url === null || !checkoutUrlIsXpay(session.url)) {
    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: PaymentStatus.FAILED, holdsUntil: null },
    });
    throw new AppError(502, "CARD_NOT_AVAILABLE", "Card payment is not available.");
  }

  await prisma.payment.update({
    where: { id: payment.id },
    data: { sessionId: session.id },
  });

  await writeAuditLog({
    action: "payment.card_started",
    actorId: buyer.id,
    targetType: "Payment",
    targetId: payment.id,
    meta: {
      orderNumber: payment.orderNumber,
      amountCents: payment.amountCents,
      ...(price.couponCode === null ? {} : { coupon: price.couponCode }),
    },
    origin,
  });

  return { url: session.url, orderNumber: payment.orderNumber };
}

/* -- InstaPay --------------------------------------------------------------- */

export type InstapayCheckout = {
  orderNumber: number;
  amountCents: number;
  currency: string;
  /** Already waiting from before, rather than made just now. */
  existing: boolean;
};

export async function startInstapayCheckout(
  buyer: Buyer,
  code: string | null,
  lang: "ar" | "en",
  origin: RequestOrigin,
): Promise<InstapayCheckout> {
  const settings = await prisma.siteSettings.findFirst({ select: { isInstapayOn: true } });
  if (settings !== null && !settings.isInstapayOn) {
    throw new AppError(503, "INSTAPAY_NOT_AVAILABLE", "Transfer payment is not available.");
  }

  const price = await agreePrice(buyer, code);

  /*
   * Asking again returns the same request while the price holds.
   *
   * A student who has sent the transfer and comes back to the page must see
   * the order number they put in the WhatsApp message, not a new one — the
   * owner is matching the two by hand. So an existing request for the same
   * money is handed straight back.
   */
  const waiting = await prisma.payment.findFirst({
    where: {
      userId: buyer.id,
      provider: PaymentProvider.INSTAPAY,
      status: PaymentStatus.PENDING,
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, orderNumber: true, amountCents: true, currency: true, couponId: true },
  });

  if (waiting !== null && waiting.amountCents === price.payCents && waiting.couponId === price.couponId) {
    return {
      orderNumber: waiting.orderNumber,
      amountCents: waiting.amountCents,
      currency: waiting.currency,
      existing: true,
    };
  }

  const payment = await holdAndCreate({
    buyer,
    price,
    provider: PaymentProvider.INSTAPAY,
    holdsUntil: instapayHoldUntil(),
    lang,
  });

  await writeAuditLog({
    action: "payment.instapay_started",
    actorId: buyer.id,
    targetType: "Payment",
    targetId: payment.id,
    meta: {
      orderNumber: payment.orderNumber,
      amountCents: payment.amountCents,
      ...(price.couponCode === null ? {} : { coupon: price.couponCode }),
    },
    origin,
  });

  return {
    orderNumber: payment.orderNumber,
    amountCents: payment.amountCents,
    currency: payment.currency,
    existing: false,
  };
}
