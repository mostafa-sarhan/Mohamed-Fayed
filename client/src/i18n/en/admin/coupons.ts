/**
 * The discount codes.
 *
 * English is the source of truth; ../../ar/admin/coupons.ts is its mirror.
 * The design's own word for this page is "الكوبونات", and the code itself is
 * always Latin — students type it off a screen — so it is never translated.
 */
import { counterFor } from "../../plural";

const count = counterFor("en");

export const coupons = {
  title: "Coupons",
  /** The price a coupon comes off, which lives in Settings. */
  subtitle: (price: string) => `Taken off the current price, ${price}. Change the price in Settings.`,
  newCoupon: "New coupon",
  loading: "Loading\u2026",
  empty: "No coupons yet. A coupon comes off whatever the course costs at the time.",

  table: {
    code: "Code",
    discount: "Discount",
    pays: "Student pays",
    used: "Used",
    ends: "Ends",
    status: "Status",
    /** The switch column, for a screen reader. */
    onOrOff: "On or off",
  },

  /** On the phone card, after the count: "12 of 50 used". */
  usedSuffix: "used",
  usedOf: (uses: string, limit: string) => `${uses} of ${limit}`,
  noEndDate: "No end date",
  /** The switch, which names the coupon rather than saying "switch". */
  switchLabel: (code: string) => `${code} is on`,

  states: {
    active: "Active",
    paused: "Paused",
    "used-up": "Used up",
    ended: "Ended",
  },

  make: {
    title: "New coupon",
    pending: "Saving\u2026",
    submit: "Make the coupon",
    code: "Code",
    codeHint: "Letters and digits. Students may type it in any case.",
    discount: "Discount",
    percentChoice: "A percentage",
    amountChoice: "An amount",
    percent: "Percent off",
    amount: (currency: string) => `Amount off (${currency})`,
    /** What the student would pay, worked out as the owner types. */
    preview: (now: string, before: string) => `A student pays ${now} instead of ${before}.`,
    limit: "Limit (optional)",
    limitHint: "How many times it may be used. Empty means no limit.",
    lastDay: "Last day (optional)",
    lastDayHint: "It works all through that day, Cairo time.",

    badCode: "A code is 3 to 20 letters and digits, with no spaces.",
    badPercent: "A percentage between 1 and 99.",
    badAmount: "Enter an amount, like 500.",
    wholePounds: "A whole number of pounds.",
    badLimit: "A limit is a whole number of uses, or leave it empty.",
    exists: "There is already a coupon with that code.",
    failed: "That didn\u2019t save. Try again.",
  },

  /** Unused by the page today, but the count a coupon's row would read. */
  uses: (n: number) => count(n, { one: "{n} use", other: "{n} uses" }),
};
