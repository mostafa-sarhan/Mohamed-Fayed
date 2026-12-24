/**
 * The page a student lands on when XPay sends them back.
 *
 * Every one of these says what happened *and* what to do next. A payment page
 * that says only "failed" leaves somebody who has possibly just been charged
 * with nowhere to go, which is the worst moment on the whole site to be
 * unhelpful.
 */
export const payment = {
  meta: {
    title: "Your payment",
    description: "How your payment for the course is going.",
  },

  /** While the server has not settled it yet. */
  waiting: {
    heading: "Checking your payment.",
    detail: "This usually takes a few seconds. Keep this page open.",
    /** After a minute. */
    slow: {
      heading: "This is taking longer than usual.",
      detail:
        "Your bank may still be confirming it. Leave this page open — the " +
        "moment it goes through, the course opens and you get an email. " +
        "If nothing has happened in ten minutes, message us and quote your " +
        "order number.",
    },
  },

  opened: {
    heading: "The course is yours.",
    detail: "Everything is unlocked. We have emailed you the receipt.",
    action: "Start the course",
  },

  failed: {
    heading: "The payment did not go through.",
    detail:
      "Nothing has been taken. Your bank may have declined it, or the " +
      "payment was cancelled. You can try again, or pay by transfer instead.",
    action: "Try again",
  },

  expired: {
    heading: "This payment page has expired.",
    detail:
      "Nothing has been taken. Start again from the course page and your " +
      "place is held while you pay.",
    action: "Back to the course",
  },

  missing: {
    heading: "We cannot find this payment.",
    detail:
      "The link may be incomplete, or the payment may belong to another " +
      "account. Check you are signed in with the address you paid with.",
    action: "Back to the course",
  },

  /** The order number line, which is what support asks for. */
  order: (number: string) => `Order ${number}`,
  amount: "Amount",
};
