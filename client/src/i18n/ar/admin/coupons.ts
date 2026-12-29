import type { AdminCouponsDict } from "../../types";
import { counterFor } from "../../plural";

/** See ../../en/admin/coupons.ts — English is the source of truth. */
const count = counterFor("ar");

export const coupons = {
  title: "الكوبونات",
  subtitle: (price: string) => `بيتخصم من السعر الحالي، ${price}. غيّر السعر من الإعدادات.`,
  newCoupon: "كوبون جديد",
  loading: "بنحمّل…",
  empty: "مافيش كوبونات لحد دلوقتي. الكوبون بيتخصم من سعر الكورس وقتها.",

  table: {
    code: "الكود",
    discount: "الخصم",
    pays: "الطالب هيدفع",
    used: "اتستخدم",
    ends: "آخر يوم",
    status: "الحالة",
    onOrOff: "شغّال ولا لأ",
  },

  usedSuffix: "اتستخدم",
  usedOf: (uses: string, limit: string) => `${uses} من ${limit}`,
  noEndDate: "من غير تاريخ انتهاء",
  switchLabel: (code: string) => `${code} شغّال`,

  states: {
    active: "شغّال",
    paused: "موقوف",
    "used-up": "خلص",
    ended: "انتهى",
  },

  make: {
    title: "كوبون جديد",
    pending: "بنحفظ…",
    submit: "اعمل الكوبون",
    code: "الكود",
    codeHint: "حروف وأرقام. الطالب يقدر يكتبه بأي حالة.",
    discount: "الخصم",
    percentChoice: "نسبة",
    amountChoice: "مبلغ",
    percent: "نسبة الخصم",
    amount: (currency: string) => `المبلغ المخصوم (${currency})`,
    preview: (now: string, before: string) => `الطالب هيدفع ${now} بدل ${before}.`,
    limit: "الحد الأقصى (اختياري)",
    limitHint: "كام مرة ينفع يتستخدم. سيبه فاضي يعني من غير حد.",
    lastDay: "آخر يوم (اختياري)",
    lastDayHint: "بيشتغل طول اليوم ده بتوقيت القاهرة.",

    badCode: "الكود من 3 لـ 20 حرف ورقم، من غير مسافات.",
    badPercent: "نسبة بين 1 و 99.",
    badAmount: "اكتب مبلغ، زي 500.",
    wholePounds: "مبلغ بالجنيه الصحيح.",
    badLimit: "الحد الأقصى رقم صحيح، أو سيبه فاضي.",
    exists: "في كوبون بالكود ده أصلًا.",
    failed: "ماتحفظش. جرّب تاني.",
  },

  uses: (n: number) =>
    count(n, {
      zero: "ماتستخدمش",
      one: "اتستخدم مرة",
      two: "اتستخدم مرتين",
      few: "اتستخدم {n} مرات",
      many: "اتستخدم {n} مرة",
      other: "اتستخدم {n} مرة",
    }),
} satisfies AdminCouponsDict;
