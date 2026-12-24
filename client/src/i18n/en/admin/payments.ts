/**
 * The payments list.
 *
 * English is the source of truth; ../../ar/admin/payments.ts is its mirror.
 *
 * There is no wording here for approving or refusing a transfer, and that is
 * deliberate: the page cannot do it yet, and a button in a dictionary is a
 * button somebody will wire up.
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

  /** The student's row opens the student. */
  openStudent: (email: string) => `Open ${email}`,
};

function group(n: number): string {
  return new Intl.NumberFormat("en-GB").format(n);
}
