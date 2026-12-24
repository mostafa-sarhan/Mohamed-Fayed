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
import { afterResponse } from "../../../lib/after-response.js";
import { sendTransferWaiting } from "../../../lib/payments/payment-mail.js";
import {
  CARD_MINIMUM_CENTS,
  cardCanCharge,
  isCardProviderReady,
} from "../../../lib/payments/card-provider.js";
import { cardHoldUntil, instapayHoldUntil } from "../../../lib/payments/holds.js";
import { faultLine, xpay, XpayError } from "../../../lib/payments/xpay/client.js";
import { AppError } from "../../../utils/app-error.js";
import { couponUses, currentOffer, quoteFor } from "./offer.service.js";
import { catchUp } from "./payment-status.service.js";

/** The one course, for a checkout. */
async function theCourse(tx: Prisma.TransactionClient) {
  const course = await tx.course.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true, title: true, titleAr: true, currency: true, isEnrollmentOpen: true },
  });
  if (course === null) throw new AppError(404, "COURSE_NOT_FOUND", "There is no course yet.");
  return course;
}

/**
 * The name to put in front of the buyer, in the language he is buying in.
 *
 * XPay shows the line item's name on its own page, and it was always the
 * stored English one — so a student reading an Arabic page, who chose to pay
 * in Arabic, reached the payment form and was shown "AI Commercials".
 *
 * Falls back to the English name rather than to nothing: a line item with no
 * name is worse than one in the wrong language, and until the owner writes an
 * Arabic name this is exactly what happened before.
 */
function courseNameFor(
  course: { title: string; titleAr: string | null },
  lang: "ar" | "en",
): string {
  if (lang !== "ar") return course.title;
  const arabic = course.titleAr?.trim() ?? "";
  return arabic === "" ? course.title : arabic;
}

export type Buyer = {
  id: string;
  email: string;
  status: UserStatus;
};

/**
 * The buyer, read fresh from the database.
 *
 * Read here rather than taken from the guard's context, which carries only
 * ids: a suspension or a corrected address from a moment ago has to count,
 * and the one request where that matters is the one that takes money.
 */
export async function buyerById(userId: string): Promise<Buyer> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, status: true },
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

  const offer = await currentOffer(buyer.id);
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

  /*
   * The launch places running out is **not** a reason to refuse.
   *
   * They are places at the launch price, not places on the course: when they
   * have gone the full price comes back by itself and the course goes on
   * selling. What must never happen is the launch price being given to one
   * student too many, and that is checked under the lock in `holdAndCreate`.
   */
  const quote = await quoteFor(code, buyer.id);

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

/** Two presses this close together are one press. Longer than XPay may take to answer. */
const SAME_MOMENT_MS = 25_000;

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
  /** An earlier request at another price, which this one stands in for. */
  replaces?: string | undefined;
}): Promise<{ id: string; orderNumber: number; amountCents: number; currency: string }> {
  return prisma.$transaction(async (tx) => {
    const course = await theCourse(tx);

    await tx.$queryRaw`SELECT "id" FROM "Course" WHERE "id" = ${course.id} FOR UPDATE`;

    /*
     * The same person, twice in the same moment.
     *
     * Two tabs, or a press the network sent twice. The second would make a
     * second session, and a student who then finished both would have paid
     * twice. Asked only about the last few seconds: an attempt older than
     * that has its session by now and was dealt with before coming here, and
     * one whose server died half-way must not lock him out.
     */
    const twin = await tx.payment.findFirst({
      where: {
        userId: args.buyer.id,
        provider: args.provider,
        status: PaymentStatus.PENDING,
        createdAt: { gt: new Date(Date.now() - SAME_MOMENT_MS) },
        ...(args.replaces === undefined ? {} : { id: { not: args.replaces } }),
      },
      select: { id: true },
    });
    if (twin !== null) {
      throw new AppError(409, "PAYMENT_ALREADY_STARTED", "This payment has just been started.");
    }

    /*
     * The price again, inside the lock.
     *
     * The price agreed a moment ago was worked out without waiting for
     * anybody, so somebody else may have taken the last launch place since.
     * This is the count that cannot be overtaken between reading and
     * writing. A different answer refuses the attempt, and the page shows
     * the new price for the student to agree to.
     */
    const offer = await currentOffer(args.buyer.id);
    if (offer.priceCents !== args.price.listPriceCents) {
      throw new AppError(409, "NO_SEATS_LEFT", "The launch places have all gone.");
    }

    if (args.price.couponId !== null) {
      const coupon = await tx.coupon.findUnique({
        where: { id: args.price.couponId },
        select: { maxUses: true },
      });
      if (coupon?.maxUses != null) {
        const used = await couponUses(args.price.couponId, args.buyer.id);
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

/** How long an attempt can still be paid at XPay: its sessions last a day. */
const ATTEMPT_LIVES_MS = 24 * 60 * 60 * 1000;

/**
 * What to do about an attempt this student has already made.
 *
 * Pressing the button twice is the ordinary thing a nervous person does, and
 * it must never be how somebody pays twice. So before a new session is made,
 * XPay is asked what became of the last one:
 *
 * - **Paid.** The delivery is late or lost. It is settled now, and there is
 *   nothing left to buy.
 * - **Finished but not paid**, which is Fawry: he has a code and is on his way
 *   to a shop with it. That code goes on working whatever we do here, so a
 *   second way to pay is not offered while it does.
 * - **Still open, for the same money.** He is sent back to the same page.
 * - **Anything else** is ended at XPay first, so that it cannot be paid later,
 *   and only then let go here.
 *
 * The hold having lapsed does not matter: it is about the place, not about
 * whether the page can still take money.
 */
async function standingAttempt(buyer: Buyer, price: AgreedPrice): Promise<CardCheckout | null> {
  const last = await prisma.payment.findFirst({
    where: {
      userId: buyer.id,
      provider: PaymentProvider.XPAY,
      status: PaymentStatus.PENDING,
      sessionId: { not: null },
      createdAt: { gt: new Date(Date.now() - ATTEMPT_LIVES_MS) },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      sessionId: true,
      amountCents: true,
      orderNumber: true,
      couponId: true,
      holdsUntil: true,
    },
  });
  if (last === null || last.sessionId === null) return null;

  let session;
  try {
    session = await xpay().getSession(last.sessionId);
  } catch {
    // Not known is not "not paid". Nothing new is started on a guess.
    throw providerUnreachable();
  }

  if (session.paymentStatus === "paid") {
    await catchUp(last.sessionId);
    const enrolled = await prisma.enrollment.count({
      where: { userId: buyer.id, revokedAt: null },
    });
    if (enrolled > 0) {
      throw new AppError(409, "ALREADY_ENROLLED", "You already have this course.");
    }
    // Paid, and something about it did not agree. The owner is looking at
    // it; taking the money a second time is not the way to sort it out.
    throw paymentWaiting();
  }

  const over = session.isExpired || session.status === "expired";
  if (session.status === "complete" && !over) {
    throw paymentWaiting();
  }

  const held = last.holdsUntil !== null && last.holdsUntil.getTime() > Date.now();
  const sameMoney = last.amountCents === price.payCents && last.couponId === price.couponId;
  if (!over && held && sameMoney && session.url !== null && checkoutUrlIsXpay(session.url)) {
    return { url: session.url, orderNumber: last.orderNumber };
  }

  if (!over) {
    try {
      await xpay().expireSession(last.sessionId);
    } catch {
      // Let go of here all the same. If it is somehow paid after this,
      // `settlePayment` opens the course and tells the owner.
    }
  }
  await prisma.payment.updateMany({
    // The status again, so a payment settling this very moment is not undone.
    where: { id: last.id, status: PaymentStatus.PENDING },
    data: { status: PaymentStatus.CANCELLED, holdsUntil: null },
  });
  return null;
}

function paymentWaiting(): AppError {
  return new AppError(
    409,
    "PAYMENT_WAITING",
    "A payment you already started is waiting to be completed.",
  );
}

/**
 * An unreachable provider is the student's problem to see, not a 500.
 *
 * The provider's own message is deliberately not passed through; it can echo
 * the request, and the request carries the key.
 */
function providerUnreachable(): AppError {
  return new AppError(
    502,
    "CARD_PROVIDER_UNREACHABLE",
    "The card provider could not be reached. Try again, or pay by transfer.",
  );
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
   * Below what XPay will charge.
   *
   * Refused here, before a row or a session exists, because XPay refuses it
   * too — and its refusal arrives as a failed payment the student reads as
   * "it did not go through", with no way for either of us to know that the
   * amount was the reason. The transfer is still open to him, and the answer
   * carries the figure so the page can say which and why rather than
   * guessing. See CARD_MINIMUM_CENTS.
   */
  if (!cardCanCharge(price.payCents)) {
    throw new AppError(
      409,
      "AMOUNT_BELOW_CARD_MINIMUM",
      "That amount is below the least a card can be charged.",
      { minimumCents: CARD_MINIMUM_CENTS, payCents: price.payCents },
    );
  }

  const standing = await standingAttempt(buyer, price);
  if (standing !== null) return standing;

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
      productName: courseNameFor(await theCourse(prisma), lang),
      // XPay fills the token in with the session's own id.
      returnUrl: `${site}/${lang}/payment/{CHECKOUT_SESSION_ID}`,
      cancelUrl: `${site}/${lang}/payment/{CHECKOUT_SESSION_ID}?cancelled=1`,
      email: buyer.email,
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

    if (error instanceof XpayError) {
      /*
       * Why it was refused, written down once.
       *
       * The student is told the same calm thing either way, because none of
       * XPay's vocabulary means anything to him. The owner needs the
       * opposite: without this line a refusal left no trace at all, and
       * "it did not go through" was the whole of what anybody could know.
       *
       * The order number is here so the line can be tied to the row, and
       * `faultLine` is three fields wide by construction — no body, no
       * message, no headers, no key.
       */
      console.warn(
        `[xpay] session refused for order ${String(payment.orderNumber)}: ` +
          `${faultLine(error.fault)}`,
      );
      throw providerUnreachable();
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
    replaces: waiting?.id,
  });

  /*
   * The request this one stands in for is let go of.
   *
   * It was left standing, and that was wrong three ways over. It went on
   * holding a launch place and a coupon use for two days, so one student
   * asking twice at two different prices took two of the places — the second
   * of them from somebody else. It stayed in the owner's queue, so he was
   * shown two transfers to approve for one student and could perfectly
   * reasonably approve the stale one, at the old price. And the student had
   * two order numbers for one transfer, only one of which the owner was
   * looking for.
   *
   * Only a row that is still PENDING, and only this student's: a `where`
   * rather than a read-then-write, so a transfer the owner approves in this
   * same moment is not cancelled out from under him.
   */
  if (waiting !== null) {
    await prisma.payment.updateMany({
      where: {
        id: waiting.id,
        userId: buyer.id,
        provider: PaymentProvider.INSTAPAY,
        status: PaymentStatus.PENDING,
      },
      data: { status: PaymentStatus.CANCELLED, holdsUntil: null },
    });
  }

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

  // The owner hears of it without having the dashboard open. Afterwards, and
  // on its own: a letter that will not send must not cost the student his order.
  afterResponse("transfer-waiting", () => sendTransferWaiting(payment.id));

  return {
    orderNumber: payment.orderNumber,
    amountCents: payment.amountCents,
    currency: payment.currency,
    existing: false,
  };
}
