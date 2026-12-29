/**
 * The join page: the account and the payment, on one screen.
 *
 * No price is in here and no count of places. Both are the server's, and the
 * functions below take them already formatted and only put words round them.
 */
export const join = {
  meta: {
    title: "Join the course",
    description: "Join the course on commercials with AI. Make your account and pay on one page.",
  },

  heading: "Join the course.",

  account: {
    heading: "Your account",
    passwordPlaceholder: "Password, 8 characters or more",
    haveAccount: "Have an account?",
    signIn: "Sign in",
    /** Followed by the address itself, in its own element. */
    joiningAs: "You will join as",
    change: "Change",
  },

  /** Correcting an address nobody has confirmed yet. */
  changeEmail: {
    heading: "Correct your email",
    email: "Your right email",
    password: "Your password",
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    wrongPassword: "That password is not right.",
    alreadyConfirmed: "This email is already confirmed.",
  },

  /** Asked for after paying, and never in the way of it. */
  confirm: {
    lead: "Confirm your email. We sent a link to",
    resend: "Send it again",
    sent: "Sent ✓",
    failed: "That did not send. Try again in a moment.",
    wrong: "Wrong email?",
    later: "Continue, and confirm later",
  },

  pay: {
    heading: "How will you pay?",
    card: { name: "Card", detail: "The course opens right away" },
    instapay: { name: "InstaPay", detail: "Opens once we see the transfer" },
    payCard: (amount: string) => `Pay ${amount}`,
    payInstapay: "Continue with InstaPay",
    cardHint: "You pay on the secure payment page. We never keep your card details.",
    /**
     * Why the card is not among the ways to pay on this particular bill.
     *
     * Said plainly and without blame: the coupon is doing its job, the
     * amount is simply under what a card can be charged. Shown only when
     * the card is otherwise on offer, so it never explains the absence of
     * something that was never there.
     */
    cardTooSmall: (least: string) =>
      `Card payment needs at least ${least}. Your coupon brings this below that, so pay by InstaPay instead.`,
    /**
     * The same limit, where the card is the only way the owner has switched
     * on. Pointing at InstaPay would be pointing at nothing, so it says the
     * two things that are actually open to the buyer.
     */
    cardTooSmallNoOtherWay: (least: string) =>
      `Card payment needs at least ${least}, and your coupon brings this below that. Remove the code, or write to us and we will find another way.`,
    instapayHint: "You transfer from the InstaPay app, then send a picture on WhatsApp.",
    /** This press bought nothing: the figure moved since the page was opened. */
    waitingPayment:
      "You have a payment that is still open, like a Fawry code. Pay it and the course opens by itself, or write to us on WhatsApp.",
    priceChanged: "The price has changed. Check it and press again.",
    trouble: "That did not work, and nothing was taken. Try again.",
    working: "One moment…",

    /**
     * The WhatsApp message InstaPay opens with.
     *
     * Every figure in it is the server's, and the order number comes first:
     * it is the one line the owner searches for, with a bank statement on one
     * side and this queue on the other.
     */
    whatsapp: (amount: string, email: string, code: string | null, order: string) =>
      [
        "Hello, I would like to join the course.",
        `Order: ${order}`,
        `Amount: ${amount}`,
        `Email: ${email}`,
        ...(code === null ? [] : [`Discount code: ${code}`]),
      ].join("\n"),
  },

  /** A transfer the student has told the owner about. */
  waiting: {
    heading: "Two steps left.",
    transfer: (amount: string) => `Transfer ${amount} in the InstaPay app to`,
    transferNoHandle: (amount: string) =>
      `You will transfer ${amount} in the InstaPay app. We will send you the address on WhatsApp.`,
    copy: "Copy",
    copied: "Copied ✓",
    send: "Send us a picture of the transfer on WhatsApp.",
    open: "Open WhatsApp",
    after: (order: string) =>
      `Already sent it? We are checking it. The course opens and you get an email as soon as we have. Order ${order}.`,
    otherWay: "Pay another way",
  },

  /** The green card. */
  card: {
    title: "The whole course",
    totalLabel: (amount: string) => `You pay ${amount}`,
    /** Followed by the full price, struck through. */
    launch: (seats: string) => `for the first ${seats} students, instead of`,
    instead: "instead of",
    coupon: (code: string, amount: string) => `Code ${code}: ${amount} off.`,

    codeQuestion: "Have a discount code?",
    codeLabel: "Discount code",
    apply: "Apply",
    applying: "Checking…",
    remove: "Remove it",
    rejected: "This code does not work.",
    /** It worked a moment ago and does not now: used up, or switched off. */
    stopped: "This code has stopped working, so the price is back to normal.",
    trouble: "We could not check the code. Try again.",

    refund: (days: string, percent: string) =>
      `Not for you? Your money back within ${days} days, if you watched less than ${percent}%.`,
  },

  /**
   * The reasons nobody can buy today. They look alike from the browser and
   * they are different answers to "can I join?", so each says its own.
   */
  notNow: {
    noPrice: "The price is not set yet.",
    noPriceDetail: "Send us a message and we will tell you the moment it opens.",
    closed: "The course is closed for new students just now.",
    closedDetail: "Send us a message and we will tell you when it opens again.",
    settingUp: "We are setting the payment up.",
    settingUpDetail: "Enrolment is open. Send a message and we will take it from there.",
    unknown: "We could not load the price.",
    unknownDetail: "Check your connection and try again.",
    tryAgain: "Try again",
    onWhatsApp: "WhatsApp",
    byEmail: "Email",
    seeContent: "See what is inside the course",
  },

  loading: "Loading the price",
};
