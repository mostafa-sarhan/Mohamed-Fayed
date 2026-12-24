/**
 * The student's own pages.
 *
 * Nothing here ever shows a student's name. The account is identified by its
 * email address and nothing else — no name, no initials, no avatar built from
 * either — on the page, in the menu and in the bar alike.
 */
export const account = {
  title: "Account",
  heading: "Your account.",
  emailLabel: "Email",
  signOut: "Sign out",
  signingOut: "Signing out…",

  /** The card at the top, for somebody who has the course. */
  carryOn: {
    label: "You stopped at",
    lessons: (done: number, total: number) => `${done} of ${total} lessons`,
    percent: (percent: number) => `${percent}%`,
    action: "Continue the lesson",
    /** Before there is anything to carry on with. */
    nothingYet: "The first lessons are on their way.",
  },

  /** For somebody signed in who has not bought the course. */
  notYours: {
    label: "You do not have the course yet.",
    action: "Join the course",
  },

  signIn: {
    heading: "Sign-in",
    confirmed: "Email confirmed",
    unconfirmed: "Email not confirmed",
    resend: "Send the email again",
    password: "Password",
    passwordDetail: "We email you a link to change it.",
    changePassword: "Change it",
  },

  devices: {
    heading: "Devices",
    detail: "Your account works on two devices. You can sign one out once every 7 days.",
  },

  payments: {
    heading: "Payments",
    /** "Bank card, 23 December 2026" — the date is formatted by the locale. */
    line: (how: string, when: string) => `${how}, ${when}`,
    card: "Bank card",
    instapay: "InstaPay",
    manual: "Recorded by hand",
    none: "Nothing paid on this account yet.",
  },

  look: {
    heading: "Language and look",
    language: "Language",
    theme: "Look",
    light: "Light",
    dark: "Dark",
  },

  help: {
    heading: "Need help?",
    whatsapp: "Message us on WhatsApp",
    detail: "About lessons, payment or anything that stops you.",
    action: "Send a message",
  },
};
