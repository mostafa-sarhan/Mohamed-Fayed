/**
 * The payments list.
 *
 * English is the source of truth; ../../ar/admin/payments.ts is its mirror.
 */
export const payments = {
  title: "Payments",
  subtitle: (money: string, month: string, payments: string) =>
    `${money} in ${month}, from ${payments}.`,
  payments: (n: number) => `${group(n)} payment${n === 1 ? "" : "s"}`,

  loading: "Loading\u2026",
  empty: "No payments yet. They show up here the moment one lands.",
  emptySearch: "Nothing matches that.",
  search: "Search an email or an order number",

  tabs: {
    all: "All",
    pending: "Waiting",
    paid: "Paid",
    failed: "Didn\u2019t finish",
  },

  table: {
    email: "Student",
    amount: "Amount",
    method: "Method",
    order: "Order",
    date: "Date",
    status: "Status",
  },

  /** How the money arrived. The owner's words, not the gateway's. */
  method: {
    XPAY: "Card",
    INSTAPAY: "InstaPay",
    MANUAL: "By hand",
  },

  status: {
    PENDING: "Waiting",
    PAID: "Paid",
    FAILED: "Card refused",
    CANCELLED: "Cancelled",
    REFUNDED: "Refunded",
  },

  /** The owner's two answers to "has this transfer arrived?". */
  review: {
    open: "Open course",
    refuse: "Not received",
    openFor: (email: string) => `Open the course for ${email}`,
    refuseFor: (email: string) => `The transfer from ${email} was not received`,
    order: "Order",
    openTitle: (money: string) => `Is ${money} in your account?`,
    openBody: "The course opens for him now, and he gets a receipt by email.",
    openYes: "Yes, open the course",
    refuseTitle: "The transfer was not received?",
    refuseBody: "He gets an email with this reason, and his place goes back.",
    reason: "The reason he will read",
    reasonDefault: "We could not find the transfer in the account. Please send us its picture again.",
    refuseYes: "Tell him",
    working: "One moment\u2026",
    opened: (email: string) => `The course is open for ${email}.`,
    refused: (email: string) => `We have written to ${email}.`,
    alreadyDone: "This one has already been dealt with.",
  },

  /** The student's row opens the student. */
  openStudent: (email: string) => `Open ${email}`,
};

function group(n: number): string {
  return new Intl.NumberFormat("en-GB").format(n);
}
