import type { AdminPaymentsDict } from "../../types";
import { counterFor } from "../../plural";

/** See ../../en/admin/payments.ts — English is the source of truth. */
const count = counterFor("ar");

export const payments = {
  title: "المدفوعات",
  subtitle: (money: string, month: string, payments: string) =>
    `${money} في ${month}، من ${payments}.`,
  payments: (n: number) =>
    count(n, {
      zero: "مافيش عمليات",
      one: "عملية واحدة",
      two: "عمليتين",
      few: "{n} عمليات",
      many: "{n} عملية",
      other: "{n} عملية",
    }),

  loading: "بنحمّل…",
  empty: "مافيش دفعات لسه. أول واحدة هتظهر هنا على طول.",
  emptySearch: "مافيش حاجة مطابقة.",
  search: "دوّر بالإيميل أو رقم الطلب",

  tabs: {
    all: "الكل",
    pending: "مستني",
    paid: "اتدفع",
    failed: "ماكملش",
  },

  table: {
    email: "الطالب",
    amount: "المبلغ",
    method: "الطريقة",
    order: "رقم الطلب",
    date: "التاريخ",
    status: "الحالة",
  },

  method: {
    XPAY: "كارت",
    INSTAPAY: "إنستاباي",
    MANUAL: "باليد",
  },

  status: {
    PENDING: "مستني",
    PAID: "اتدفع",
    FAILED: "الكارت اترفض",
    CANCELLED: "اتلغت",
    REFUNDED: "اترجعت",
  },

  openStudent: (email: string) => `افتح ${email}`,
} satisfies AdminPaymentsDict;
