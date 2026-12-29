/**
 * What the server says about the course, for the tests of the join and
 * content pages: the outline, a quote, and the owner's settings.
 */
import type { PublicOutline, Quote } from "../../src/features/course/course.types";

/**
 * Two modules, five lessons, two of them free.
 *
 * Small on purpose: every figure the page prints can be checked against it by
 * hand, which is the point of a fixture.
 */
export const OUTLINE: PublicOutline = {
  course: { id: "c1", title: "Making commercials with AI", subtitle: null },
  modules: [
    {
      id: "m1",
      title: "Introduction",
      description: "What the programme is, and how to get the most from it.",
      lessons: [
        { id: "l1", title: "What you will make", durationSec: 500, isFree: true },
        { id: "l2", title: "Setting up", durationSec: 305, isFree: true },
        { id: "l3", title: "The brief", durationSec: 742, isFree: false },
      ],
    },
    {
      id: "m2",
      title: "AI Fundamentals",
      /* No sentence on this one. The owner writes them, and he has not
         written this one, so the page must show none rather than borrow the
         module above's. */
      description: null,
      lessons: [
        { id: "l4", title: "Prompting", durationSec: 1200, isFree: false },
        { id: "l5", title: "Reference images", durationSec: null, isFree: false },
      ],
    },
  ],
  lessonsTotal: 5,
  freeLessonsTotal: 2,
  secondsTotal: 2747,
};

/** The launch price with no code: EGP 4,000. */
export const NO_COUPON: Quote = {
  listPriceCents: 400_000,
  discountCents: 0,
  payCents: 400_000,
  couponApplied: false,
  couponCode: null,
  pounds: 4000,
  cardPayable: true,
  cardMinimumCents: 5_000,
};

/** FAYED10 taken: EGP 3,600. */
export const WITH_COUPON: Quote = {
  listPriceCents: 400_000,
  discountCents: 40_000,
  payCents: 360_000,
  couponApplied: true,
  couponCode: "FAYED10",
  pounds: 3600,
  cardPayable: true,
  cardMinimumCents: 5_000,
};

/**
 * A code that takes the bill under what a card can be charged: EGP 40,
 * against XPay's floor of EGP 50.
 *
 * The server decides this, not the page, so the fixture carries the server's
 * verdict rather than the page working it out from the figures.
 */
export const BELOW_CARD_MINIMUM: Quote = {
  listPriceCents: 400_000,
  discountCents: 396_000,
  payCents: 4_000,
  couponApplied: true,
  couponCode: "NEARLYFREE",
  pounds: 40,
  cardPayable: false,
  cardMinimumCents: 5_000,
};

/**
 * What the server says about a code it will not take.
 *
 * The same shape as any other answer, which is the server's own decision:
 * unknown, switched off, out of date and used up are one reply, so there is
 * nothing to learn from working through a list of guesses.
 */
export const REFUSED: Quote = { ...NO_COUPON, couponApplied: false, couponCode: null };

/**
 * The owner's settings, as the public route sends them.
 *
 * A WhatsApp number and no email address: one way to pay and one way of
 * being reached, so a test about either has something to find and something
 * to miss.
 */
export const SETTINGS = {
  whatsappNumber: "+20 100 000 0000",
  supportEmail: null,
  instapayHandle: "fayed@instapay",
  replyTime: "FEW_HOURS" as const,
  isRegistrationOpen: true,
  isCardPaymentOn: true,
  // The owner's switch is on and there is still no card button, because no
  // provider is connected. This is the server's own answer, not the switch.
  cardPaymentAvailable: false,
  isInstapayOn: true,
  socials: [],
};
