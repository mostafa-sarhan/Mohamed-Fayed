/**
 * The three policy pages, word for word from the approved design.
 *
 * Their own file because they are the part of this site most likely to be
 * edited by somebody who is not changing anything else — a date, a clause, a
 * reply to a question that keeps arriving — and nothing here needs a
 * component to be opened to change it.
 *
 * `answers` is a list rather than an object: it is both the index beside the
 * text and the text itself, and a list keeps the two in the one order the
 * page reads them in. The ids are what the index links to and what sits in
 * the address bar, so they outlive a reordering.
 *
 * The numbers in `refund` come from features/policies/refund-rule.ts, which
 * is also what the calculator decides on. Where a sentence says "a fifth"
 * rather than a figure it is left as prose: that is the design's wording, and
 * a percentage spelled as a fraction is not something a constant can rewrite.
 */
export const policies = {
  /** The nav above the heading, and the names the footer and tabs use. */
  tabsLabel: "Policies",
  tabs: {
    refund: "Refund policy",
    terms: "Terms of use",
    privacy: "Privacy policy",
  },

  /** "Last updated: 24 December 2026" — the date comes from policy-date.ts. */
  updated: (date: string) => `Last updated: ${date}`,

  /** The block under the answers, drawn only for the rows that are filled in. */
  contact: {
    heading: "Still have a question?",
    lead: "Write to us and a real person will answer.",
    phone: "Phone",
    email: "Email",
    address: "Address",
    whatsapp: "Message us on WhatsApp",
    sendEmail: "Send an email",
  },

  refund: {
    /** The tab and the browser title. */
    title: "Refund policy",
    heading: (days: number) => `You have ${String(days)} days to change your mind.`,
    subtitle:
      "If you have watched less than a fifth of the course, you get all your money back.",
    /** What a search engine and a shared link show. */
    description: (days: number, percent: number) =>
      `Your money back within ${String(days)} days of paying, as long as you have watched less than ${String(percent)}% of the course.`,

    /** The panel beside the heading. It explains the rule; it asks nothing. */
    calculator: {
      days: "How many days since you paid?",
      /** The last chip: more days than the policy allows. */
      more: "More",
      watched: "How much have you watched?",
      /** Read out when the verdict changes, so it is not a silent panel. */
      verdicts: {
        inTime: (percent: number) => ({
          title: "You get it all back.",
          note: `You are in time and have watched less than ${String(percent)}%.`,
        }),
        tooLate: (days: number) => ({
          title: "The time has passed.",
          note: `Refunds are open for the first ${String(days)} days only.`,
        }),
        watchedTooMuch: (percent: number) => ({
          title: "You have watched a lot.",
          note: `It has to be less than ${String(percent)}% of the course.`,
        }),
      },
    },

    answers: [
      {
        id: "q0",
        question: "When can I get a refund?",
        answer: (days: number, percent: number) =>
          `Within ${String(days)} days of paying, as long as you have watched less than ${String(percent)}% of the course\u2019s running time. Free lessons do not count.`,
      },
      {
        id: "q1",
        question: "How do I ask?",
        answer: () =>
          "Write to us from the email you signed up with, on WhatsApp or by email, and say you want a refund. You do not need to give a reason.",
      },
      {
        id: "q2",
        question: "How does the money come back?",
        /* The seven here is the bank's, not the policy's: working days to send
           a refund, which is a different number that happens to match. */
        answer: () =>
          "The way you paid. Card payments go back to the card, InstaPay by transfer. We send it within 7 working days of approving, and your bank may take longer to show it.",
      },
      {
        id: "q3",
        question: "What happens to the course?",
        answer: () =>
          "It closes on your account when the refund is made. Your account itself stays.",
      },
      {
        id: "q4",
        question: "Paid twice by mistake?",
        answer: () =>
          "The extra payment is returned in full at any time, without the conditions above.",
      },
      {
        id: "q5",
        question: "What about exchanges?",
        answer: () =>
          "The course is a single product, so there is nothing to exchange it for. If a lesson does not work for you, tell us and we will fix it.",
      },
      {
        id: "q6",
        question: "Your rights in law",
        answer: () =>
          "Nothing here removes a right that Egypt\u2019s consumer protection law gives you.",
      },
    ],
  },

  terms: {
    title: "Terms of use",
    heading: "The course is yours, on two devices.",
    subtitle:
      "You pay once and watch at your own pace. It is for one person, and lessons are not to be recorded or passed on.",
    description:
      "What you are buying, what lifetime access means, and the two devices an account works on.",
    /** The drawing beside the heading: two screens, and a third crossed out. */
    devicesLabel: "Two devices only",

    answers: [
      {
        id: "q0",
        question: "What are you buying?",
        answer:
          "A personal right to watch the lessons of the AI commercials course and use the files that come with them.",
      },
      {
        id: "q1",
        question: "What does lifetime access mean?",
        answer:
          "No time limit and no renewal: the course is yours for as long as the platform runs. If we ever close it, we will email you at least 60 days before.",
      },
      {
        id: "q2",
        question: "Account and devices",
        answer:
          "An account is for one person and works on two devices. You can remove one and add another once every 7 days. Keep your password to yourself.",
      },
      {
        id: "q3",
        question: "What is not allowed?",
        answer:
          "Recording, downloading, selling or publishing lessons, or sharing your account. Your email shows on the video while you watch.",
      },
      {
        id: "q4",
        question: "And if someone does?",
        answer:
          "We may suspend the account after telling them why. If you think we got it wrong, write to us and we will look again.",
      },
      {
        id: "q5",
        question: "Prices and coupons",
        answer:
          "The price on the payment page is the price you pay, in Egyptian pounds. Coupons have a limit and an end date, and cannot be combined.",
      },
      {
        id: "q6",
        question: "Paying",
        answer:
          "By card on XPay\u2019s secure page, or by InstaPay transfer. With a card the course opens once the payment is confirmed; with InstaPay, after we check the transfer.",
      },
      {
        id: "q7",
        question: "Results",
        answer:
          "The course teaches you and shows you the way, but we do not promise an income or a number of clients. That depends on your work.",
      },
      {
        id: "q8",
        question: "Other tools",
        answer:
          "The course covers tools made by other companies. Their prices and subscriptions are yours to pay and can change at any time.",
      },
      {
        id: "q9",
        question: "Ownership",
        answer: "The lessons and files belong to Mohamed Fayed. The work you make is yours.",
      },
      {
        id: "q10",
        question: "If these terms change",
        answer:
          "We will change the date above, and email you first if it matters. Egyptian law applies to these terms.",
      },
    ],
  },

  privacy: {
    title: "Privacy policy",
    heading: "We know only what we need to.",
    subtitle:
      "Your email, your progress, and the devices you sign in from. Your data is not for sale.",
    description:
      "What we keep, what we never see, who it is shared with, and how to have it deleted.",

    /** The two columns beside the heading: what we know, and what we do not. */
    know: {
      yes: "We know",
      no: "We don\u2019t",
      yesItems: ["Your email", "Where you stopped", "Your devices", "What you paid"],
      noItems: ["Your card number", "Your password", "Your messages", "Where you live"],
    },

    answers: [
      {
        id: "q0",
        question: "What do we keep?",
        answer:
          "Your email, your password in a form nobody can read, the lessons you watched and where you stopped, and your payments: amount, date and method.",
      },
      {
        id: "q1",
        question: "And devices?",
        answer:
          "The kind of device and browser, internet address and time of sign-in. We use them to protect your account and apply the two-device limit.",
      },
      {
        id: "q2",
        question: "Card details",
        answer:
          "You type them on XPay\u2019s page, not ours. The card number never reaches us and we do not store it.",
      },
      {
        id: "q3",
        question: "Signing in with Google",
        answer:
          "We take only your email and name from Google. We cannot see your password or messages.",
      },
      {
        id: "q4",
        question: "Who sees it?",
        answer:
          "Mohamed Fayed, to run the course, and the companies that run the site: hosting, email, and XPay for payments. Each gets only what its job needs.",
      },
      {
        id: "q5",
        question: "Cookies",
        answer:
          "We use them to keep you signed in and remember your language and theme. There are no advertising cookies.",
      },
      {
        id: "q6",
        question: "How long do we keep it?",
        answer:
          "For as long as you have an account. If you ask us to delete it, we do so within 30 days, except payment records the law requires us to keep.",
      },
      {
        id: "q7",
        question: "What are your rights?",
        answer:
          "To ask for a copy of your data, correct it, or have it deleted. Write to us from your registered email.",
      },
    ],
  },
};
