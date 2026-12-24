/**
 * How the site behaves: the price, the launch offer, and how students reach
 * the owner.
 *
 * English is the source of truth; ../../ar/admin/settings.ts is its mirror.
 * Platform names — Instagram, TikTok, InstaPay — are names and stay as they
 * are in both, which is also how the design writes them.
 */
import { counterFor } from "../../plural";

const count = counterFor("en");

export const settings = {
  title: "Settings",
  subtitle: "Price, launch offer, contact details and payment.",
  loading: "Loading\u2026",
  saved: "Saved.",
  failed: "That didn\u2019t save. Try again.",

  price: {
    title: "Price and launch offer",
    description:
      "One place for the price. The site, the payment page and the coupons all read it from here.",
    fullPrice: "Full price",
    egp: "EGP",
    offer: "Launch offer",
    offerHint: "Shows the green strip and the lower price.",
    offerPrice: "Offer price",
    forTheFirst: "For the first",
    studentsSuffix: "students",

    /** What is actually being charged, which is not always what is typed. */
    running: (price: string, left: string, total: string) =>
      `Students pay ${price} \u2014 ${left} of ${total} places left.`,
    plain: (price: string) => `Students pay ${price}.`,
    soldOut: (price: string) => `The places are gone, so students pay ${price} again.`,

    badPrice: "The full price is a whole number of pounds.",
    badOfferPrice: "The offer price is a whole number of pounds.",
    offerTooHigh: "The offer price has to be lower than the full price.",
    badSeats: "An offer covers at least one place.",
  },

  contact: {
    title: "WhatsApp, email and address",
    description: "Where students reach you.",
    whatsapp: "WhatsApp number",
    whatsappPlaceholder: "+20 10 1234 5678",
    whatsappHint: "The number only, not a link. An Egyptian one can be written as usual: 01012345678.",
    badWhatsapp: "That WhatsApp number is not right. Write the number only, like 01012345678.",
    email: "Support email",
    emailPlaceholder: "hello@yourdomain.com",
    addressEn: "Address, in English",
    addressAr: "Address, in Arabic",
    addressHint: "Optional. An empty one is simply not shown on that language\u2019s page.",
  },

  instapay: {
    title: "InstaPay",
    description: "Shown to the student on the payment page, to transfer to.",
    address: "InstaPay address",
    addressPlaceholder: "name@instapay",
    replyTime: "What you usually reply in",
    replyTimeHint:
      "A promise you cannot keep is worse than none, so one of these is \u201cdo not show a time\u201d.",
    fewHours: "A few hours",
    within24: "Within 24 hours",
    noTime: "Do not show a time",
  },

  socials: {
    title: "Social links",
    description: "An empty one is hidden from the footer.",
    /** "Instagram and TikTok must be a full address…" */
    badUrls: (names: string) => `${names} must be a full address starting with https://, or empty.`,
    and: " and ",
  },

  open: {
    title: "Open or closed",
    description: "For a pause, without taking the site down.",
    joining: "New students can join",
    joiningHint: "When off, the join buttons say the course is closed.",
    card: "Card payment",
    cardHint: "When off, only InstaPay shows.",
    instapay: "InstaPay",
    instapayHint: "When off, only card shows.",
    noWayToPay:
      "With both off there is no way to pay, so the join buttons will say the course is closed.",
  },

  saveContact: "Save contact details",

  /** Unused today; the count a seats line would read if it named them. */
  places: (n: number) => count(n, { one: "{n} place", other: "{n} places" }),
};
