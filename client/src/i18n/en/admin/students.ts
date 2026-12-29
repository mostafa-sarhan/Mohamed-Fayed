/**
 * The student list and one student's page.
 *
 * English is the source of truth; ../../ar/admin/students.ts is its mirror.
 * The words for the states themselves — "Enrolled", "Suspended" — are the
 * design's table of terms, and the Arabic side uses the exact words it gives.
 */
import { counterFor } from "../../plural";

const count = counterFor("en");

export const students = {
  title: "Students",
  /** "40 accounts · 12 enrolled". The two halves arrive separately. */
  summary: (accounts: string, enrolled: string) => `${accounts} · ${enrolled} enrolled`,
  accounts: (n: number) => count(n, { one: "{n} account", other: "{n} accounts" }),
  exportCsv: "Export CSV",

  filters: {
    label: "Filter students",
    all: "All",
    enrolled: "Enrolled",
    unpaid: "Unpaid",
    suspended: "Suspended",
    flagged: "Flagged",
  },

  search: "Search name or email",

  table: {
    student: "Student",
    access: "Access",
    devices: "Devices",
    joined: "Joined",
    lastActive: "Last active",
    /** The chevron column, for a screen reader. */
    open: "Open",
    /** "2 of 3" devices. */
    ofLimit: (used: string, limit: string) => `${used} of ${limit}`,
  },

  loading: "Loading students\u2026",
  emptyAll: "No students yet. They appear here as soon as somebody signs up.",
  emptySearch: "Nothing matches that. Try a different search or filter.",

  /** The pills, which are the design's own words. */
  tags: {
    enrolled: "Enrolled",
    unpaid: "Unpaid",
    suspended: "Suspended",
    flagged: "Flagged",
  },

  /** -- one student ------------------------------------------------- */
  one: {
    /** The heading before the student's name has arrived. */
    heading: "Student",
    back: "All students",
    loading: "Loading\u2026",
    notFound: "Student not found",
    notFoundBody:
      "There is no student with that address. They may have been removed, or the link may be " +
      "out of date.",
    emailNotConfirmed: "Email not confirmed",
    /** "· joined 21 Dec · last active 2 hours ago", desktop only. */
    joined: (day: string) => `joined ${day}`,
    separator: " \u00b7 ",

    grantAccess: "Grant access",
    resetDevices: "Reset devices",
    liftSuspension: "Lift suspension",
    suspend: "Suspend",

    access: {
      title: "Access",
      course: "Course",
      status: "Status",
      paid: "Paid",
      notPaid: "Not paid yet",
      method: "Method",
      joined: "Joined",
      byHand: "Given by hand",
      card: "Card",
      instapay: "InstaPay",
      reference: (reference: string) => `Reference ${reference}`,
      removedOn: (day: string) => `Access removed ${day}`,
      suspendedOn: (day: string) => `Suspended ${day}`,
      suspendedNoDay: "Suspended",
      remove: "Remove access",
    },

    devices: {
      title: "Signed-in devices",
      none: "Not signed in on any device.",
      signOut: "Sign out",
      signingOut: "Signing out\u2026",
      wasSignedOut: (label: string) => `${label} was signed out.`,
      wasAlreadySignedOut: (label: string) => `${label} was already signed out.`,
      cooldown: (day: string) =>
        `They cannot swap devices again until ${day}. Resetting their devices clears this.`,
    },

    /**
     * The note about one account collecting the course's film keys.
     *
     * Written as a measurement and not as an accusation: it says what was
     * counted and leaves the owner to decide, because the same pattern has
     * honest causes and the student on the other end of it has paid.
     */
    keyRush: {
      title: "Film keys",
      body: (lessons: string, total: string, when: string) =>
        `${lessons} of ${total} asked for in a few minutes, ${when}. ` +
        "Watching asks for one at a time, so this may be someone saving the films. " +
        "Nothing has been blocked.",
      lessons: (n: number) => count(n, { one: "{n} lesson", other: "{n} lessons" }),
      total: (n: number) => count(n, { one: "{n} lesson", other: "{n} lessons" }),
    },

    activity: {
      title: (days: string) => `Device activity \u00b7 last ${days}`,
      /*
       * Every count in these two sentences arrives already worded.
       *
       * Arabic has six plural forms and puts the number in a different place
       * in some of them, so a sentence built out of bare digits here would be
       * right in English and wrong in Arabic however carefully it was glued
       * together.
       */
      flagged: (devices: string, refused: string, days: string) =>
        `${devices} and ${refused} in ${days}. This account may be shared.`,
      calm: (devices: string, refused: string) => `Nothing unusual. ${devices} used, ${refused}.`,
      days: (n: number) => count(n, { one: "{n} day", other: "{n} days" }),
      devicesUsed: (n: number) => count(n, { one: "{n} device", other: "{n} devices" }),
      /** The warning counts *different* devices; the calm line just counts. */
      differentDevices: (n: number) =>
        count(n, { one: "{n} different device", other: "{n} different devices" }),
      refusedSignIns: (n: number) =>
        count(n, {
          zero: "no refused sign-ins",
          one: "{n} refused sign-in",
          other: "{n} refused sign-ins",
        }),
      device: "Device",
      when: "When",
      result: "Result",
      signedIn: "Signed in",
      swappedIn: "Swapped in",
      refused: "Refused",
      cooldown: "Cooldown",
    },
  },

  /** -- the four things the owner can do ------------------------------ */
  reason: {
    label: "Reason",
    onlyYou: "(only you see this)",
    left: (n: string) => `${n} left`,
  },

  grant: {
    title: (name: string) => `Give ${name} access`,
    pending: "Giving\u2026",
    submit: "Give access",
    how: "How did they get it?",
    instapay: "Paid by InstaPay",
    instapayHint: "Records the payment against their account.",
    free: "Free access",
    freeHint: "No payment is recorded.",
    amount: "Amount in EGP",
    amountPlaceholder: "2500",
    reference: "InstaPay reference",
    referencePlaceholder: "From the transfer receipt",
    note: "Note (optional)",
    notePlaceholder: "Why they were given it",
    done: (name: string) => `${name} now has access.`,
    money: {
      empty: "Enter the amount they paid.",
      shape: "Enter an amount, like 2500 or 2500.50.",
      zero: "Enter an amount above zero.",
      huge: "That amount is too large.",
    },
  },

  removeAccess: {
    title: (name: string) => `Remove ${name}\u2019s access?`,
    pending: "Removing\u2026",
    submit: "Remove access",
    body:
      "They'll lose the course straight away. The payment record stays as it is \u2014 " +
      "removing access is not a refund.",
    placeholder: "Refunded by bank transfer.",
    done: (name: string) => `${name} no longer has access.`,
  },

  resetDevices: {
    title: "Reset their devices?",
    pending: "Resetting\u2026",
    submit: "Reset devices",
    body: (name: string) =>
      `${name} will be signed out everywhere, and can sign in on new devices straight away ` +
      "without waiting seven days. Their access and payments are unchanged.",
    done: (name: string) => `${name}'s devices were reset.`,
  },

  suspend: {
    title: (name: string) => `Suspend ${name}?`,
    liftTitle: (name: string) => `Lift the suspension on ${name}?`,
    pending: "Suspending\u2026",
    liftPending: "Lifting\u2026",
    submit: "Suspend account",
    liftSubmit: "Lift suspension",
    body:
      "They'll be signed out of every device and can't sign in until you lift the " +
      "suspension. Their payment stays as it is.",
    liftBody:
      "They'll be able to sign in again. Their access and payments are unchanged \u2014 " +
      "they were never taken away.",
    placeholder: "Account shared \u2014 5 devices in 30 days.",
    done: (name: string) => `${name} was suspended and signed out of every device.`,
    liftDone: (name: string) => `${name} can sign in again.`,
  },

  /** Somebody else got there first; see useStudentAction. */
  clashes: {
    alreadyEnrolled: (name: string) => `${name} already has access.`,
    notEnrolled: (name: string) => `${name} does not have access.`,
    suspended: (name: string) => `${name} is suspended, so access cannot be given yet.`,
    deviceGone: "That device was already signed out.",
    gone: (name: string) => `${name} is no longer there.`,
  },
};
