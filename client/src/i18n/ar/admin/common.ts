import type { AdminCommonDict } from "../../types";

/** See ../../en/admin/common.ts — English is the source of truth. */
export const common = {
  save: "احفظ",
  saving: "بيحفظ…",
  saved: "اتحفظ",
  cancel: "إلغاء",
  undo: "تراجع",
  delete: "امسح",
  remove: "شيل",
  close: "اقفل",
  done: "تمام",
  edit: "عدّل",
  add: "ضيف",
  copy: "انسخ",
  copied: "اتنسخ",
  tryAgain: "جرّب تاني",
  retry: "عيد المحاولة",

  loading: "بيحمّل…",
  somethingWentWrong: "في حاجة غلط حصلت.",

  pages: {
    label: "الصفحات",
    previous: "السابق",
    next: "التالي",
    position: (page: string, total: string) => `صفحة ${page} من ${total}`,
  },

  open: "افتح",

  egp: "جنيه",
  money: (amount: string, currency: string) => `${amount} ${currency}`,

  backArrow: "\u2192",
  notSet: "—",
} satisfies AdminCommonDict;
