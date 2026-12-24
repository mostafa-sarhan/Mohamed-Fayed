/**
 * The course page: what is in the course, three lessons to watch for nothing,
 * and the price with the form to pay it.
 *
 * English is the source of truth for the shape; `ar/course.ts` satisfies the
 * type this file produces, so a line added here and forgotten there stops the
 * typecheck rather than reaching a reader as English on an Arabic page.
 *
 * Two kinds of string are deliberately **not** here:
 *
 * - **Module and lesson names.** They are the owner's, they come from the
 *   server, and they are shown exactly as they were typed.
 * - **Any figure.** Every number on this page — the price, the discount, the
 *   lesson count, the length of the course — is worked out by the server or
 *   counted from what it sent. The functions below take them already
 *   formatted and only put words around them.
 */
export const course = {
  /** The tab's title and the line a shared link unfurls with. */
  meta: {
    title: "The course",
    description:
      "Watch lessons from the course for free, see every module inside it, and join from this page.",
  },

  /**
   * The headline, and the one sentence under it.
   *
   * The headline is here rather than taken from the course's own title in the
   * database, and that is a decision rather than an oversight: the course has
   * one title, stored once, and this page exists in two languages. Reading
   * the column would put an English headline at the top of the Arabic page.
   */
  title: "Making commercials with AI",
  lead: "From your first prompt to a finished commercial you can hand to a client.",

  /**
   * "Watch 3 lessons for free before you pay." — only ever said when there
   * really are free lessons, and never with a number that was guessed at.
   */
  freeLessons: (count: number, formatted: string) =>
    count === 1
      ? "Watch a lesson for free before you pay."
      : `Watch ${formatted} lessons for free before you pay.`,

  join: "Join the course",
  /** What the same button says to somebody who already has the course. */
  continueLearning: "Continue learning",

  /* -- the free lessons ---------------------------------------------------- */

  doors: {
    label: "Watch for free",
    /** Under a lesson's name on the open door: "Free lesson, 8:20". */
    free: "Free lesson",
    freeAnd: (length: string) => `Free lesson, ${length}`,
    play: "Play",
    pause: "Pause",
    seek: "Position in the video",
    /**
     * The trailer, shown in the one wide door when no lesson is free.
     *
     * `trailerName` is the name on the door, where a lesson's name would be;
     * `trailerNote` sits under it where "Free lesson, 8:20" would. It makes
     * no claim about a length, because this film's length is not something
     * the page has been told.
     */
    trailer: "A look at the course",
    trailerLabel: "A look at the course",
    trailerName: "A look at the course",
    trailerNote: "A minute on what is inside",
    trailerPlay: "Play the trailer",
    /** The still, when there is no film behind it and nothing to press. */
    trailerAlt: "A still from the course",
    /** At the end of a lesson. */
    moreInside: (count: number, formatted: string) =>
      count === 1
        ? "Enjoyed it? There is one more lesson inside."
        : `Enjoyed it? There are ${formatted} more lessons inside.`,
    /** Said instead when the course has no other lessons to count. */
    moreInsidePlain: "Enjoyed it? The rest of the course is inside.",
    watchAgain: "Watch again",
    trouble: "This lesson will not play in this browser.",
  },

  /* -- the way through ----------------------------------------------------- */

  way: {
    heading: "Your way through the course.",
    /**
     * "8 modules, 39 lessons, 6 h 44 min of teaching."
     *
     * Each figure arrives twice: as a count, and as the count formatted for
     * this language. English needs the count only to choose a plural; Arabic
     * needs it to choose between four forms, which is why it is passed at
     * all. Printing the count would be wrong — it has not been through
     * `Intl`.
     */
    summary: (
      modules: number,
      modulesText: string,
      lessons: number,
      lessonsText: string,
      time: string,
    ) =>
      `${modulesText} ${modules === 1 ? "module" : "modules"}, ${lessonsText} ${
        lessons === 1 ? "lesson" : "lessons"
      }, ${time} of teaching.`,
    /** Before any lesson is published there is nothing honest to count. */
    summaryModulesOnly: (modules: number, modulesText: string) =>
      `${modulesText} ${modules === 1 ? "module" : "modules"}.`,
    /** "6 h 44 min", and "44 min" for a course under an hour. */
    hoursAndMinutes: (_hours: number, hoursText: string, _minutes: number, minutesText: string) =>
      `${hoursText} h ${minutesText} min`,
    /** On the hour: "3 h", not "3 h 0 min". */
    hours: (_hours: number, hoursText: string) => `${hoursText} h`,
    minutes: (_minutes: number, minutesText: string) => `${minutesText} min`,
    watch: "Watch",
    /** Read out in place of the padlock, which says nothing on its own. */
    locked: "Part of the paid course",
    free: "Free",
    showAll: (formatted: string) => `Show all ${formatted}`,
    showFewer: "Show fewer",
    progressLabel: "How far through the modules you are",
    moduleLabel: (number: string, title: string) => `Module ${number}: ${title}`,
  },

  /* -- paying -------------------------------------------------------------- */

  pay: {
    heading: "What will you pay?",
    /** Read out in place of the very large number, which is an image of one. */
    totalLabel: (amount: string) => `Total: ${amount}`,

    full: "The whole course",
    launch: (seats: string) => `Launch discount, first ${seats} students`,
    /** The coupon's own line in the bill: "Code FAYED10". */
    couponLine: (code: string) => `Code ${code}`,

    couponLabel: "Discount code",
    apply: "Apply",
    applying: "Checking…",
    remove: "Remove the code",
    applied: "Code applied.",
    rejected: "That code does not work.",
    /** It worked a moment ago and does not now — used up, or switched off. */
    stopped: "That code has stopped working, so the price is back to normal.",
    trouble: "We could not check that code. Try again.",
    /**
     * The price moved between opening the page and pressing the button, so
     * that press bought nothing.
     *
     * Said where the button is rather than in the coupon box, because it is
     * about the press and not about the code — the owner can change the
     * price too. The next press pays the figure now on the page.
     */
    priceChanged: "The price has changed. Check it and press again.",

    includes: [
      "All recorded modules",
      "Breakdowns of real projects",
      "Lifetime access",
      "Lifetime feedback on WhatsApp",
      "Private creative community",
    ],

    howLabel: "How to pay",
    card: { name: "Bank card", detail: "The course opens right away." },
    instapay: { name: "InstaPay", detail: "Opens after we check the transfer." },

    /** The last button, which is the only thing on the page that asks for an account. */
    createAccount: "Create an account and pay",
    confirmFirst: "Confirm your email first",
    payCard: (amount: string) => `Pay ${amount}`,
    payInstapay: "Continue on WhatsApp",

    hint: "You pay once and keep the course for life.",
    /** Followed by the address itself, in its own element. */
    opensOn: "The course opens on",

    /**
     * Enrolment is shut. The owner turned it off, and that is a decision
     * about new students rather than a gap in the setting-up.
     */
    closed: "The course is closed for new students just now.",
    closedDetail: "Follow along and we will say when it opens again.",

    /**
     * Enrolment is open and there is simply no way to take the money yet.
     *
     * This used to say the course was closed, which was the page guessing:
     * from the browser the two look the same — no button either way — but
     * they are opposite answers to "can I join?". One is no; this one is
     * yes, not through this page today. So it says what is true, and then
     * gives whichever ways of reaching him the dashboard has, because a
     * reader who wants to buy should not be left with nothing to do.
     */
    settingUp: "We are setting the payment up.",
    settingUpDetail: "Enrolment is open — send a message and we will take it from there.",
    /** Over the row of ways to reach him. */
    reachUs: "Get in touch",
    onWhatsApp: "WhatsApp",
    byEmail: "Email",
    /** Said when enrolment is open, payment is not ready, and nor is he. */
    settingUpNoContact: "Enrolment is open — payment opens here shortly.",

    /** The owner has not set a price, so there is nothing to show or take. */
    noPrice: "The price is not set yet.",

    /**
     * The WhatsApp message InstaPay opens with.
     *
     * Every figure in it comes from the server's own quote, never from
     * anything typed into the page.
     */
    /*
     * The message the student sends.
     *
     * The order number comes first after the greeting, because it is the one
     * line the owner actually searches for: he has a bank statement on one
     * side and this queue on the other, and the number is what joins them.
     */
    whatsapp: (amount: string, email: string, code: string | null, order: string) =>
      [
        "Hello, I would like to join the course.",
        `Order: ${order}`,
        `Amount: ${amount}`,
        `Email: ${email}`,
        ...(code === null ? [] : [`Discount code: ${code}`]),
      ].join("\n"),
    /** Said on the page once the owner has the request. */
    waiting: {
      heading: "Your transfer is with us.",
      detail: (order: string) =>
        `We are checking it against the account. Order ${order}. ` +
        "You will get an email the moment the course opens.",
      again: "Open WhatsApp again",
    },
  },

  /* -- the bar across the bottom ------------------------------------------- */

  bar: {
    /** The course's name, short enough for a phone. */
    name: "Making commercials with AI",
  },

  /** What the page says to somebody who already owns the course. */
  enrolled: {
    heading: "You have the course.",
    detail: "Carry on where you stopped.",
  },
};
