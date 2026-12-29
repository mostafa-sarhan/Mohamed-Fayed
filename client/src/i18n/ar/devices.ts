import type { DevicesDict } from "../types";

export const devices = {
  title: "أجهزتك",
  limitHeading: "إنت داخل على جهازين",
  limitSubheading: "حسابك يشتغل على جهازين في نفس الوقت. سجل خروج من واحد عشان تكمل على الجهاز ده.",
  listHeading: "أجهزتك",
  loading: "بنحمل أجهزتك…",

  lastActive: (when: string) => `آخر نشاط ${when}`,
  probablyThis: "على الأغلب المتصفح ده، من قبل كده",
  thisDevice: "الجهاز ده",

  signOut: "تسجيل الخروج",
  signOutNamed: (label: string) => `تسجيل الخروج من ${label}`,
  signingOut: "بنسجل الخروج…",
  selected: "متحدد",
  continueAction: "سجل الخروج وكمل",

  limitNote: "تقدر تشيل جهاز مرة كل 7 أيام. لو محتاج مساعدة كلمنا على واتساب.",
  listNote: "تقدر تكون داخل على جهازين. شيل جهاز مرة كل 7 أيام.",
} satisfies DevicesDict;
