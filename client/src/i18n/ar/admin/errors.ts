import type { AdminErrorsDict } from "../../types";

/** See ../../en/admin/errors.ts — English is the source of truth. */
export const errors = {
  generic: "في حاجة غلط حصلت. جرّب تاني.",
  offline: "مش قادر أوصل للسيرفر. اطمن على النت وجرّب تاني.",
  rateLimited: "محاولات كتير. استنى شوية وجرّب تاني.",
  validation: "راجع اللي كتبته وجرّب تاني.",

  account: {
    codeRefused: "الكود ده ماشتغلش. كل كود بيشتغل مرة واحدة، فاستنى اللي بعده.",
    passwordRefused: "دي مش كلمة السر الحالية.",
    codeLocked: "أكواد غلط كتير.",
    codeLockedUntil: (time: string) => `أكواد غلط كتير، فقفلنا الجلسة. جرّب تاني بعد ${time}.`,
    noPendingTotp: "الكود ده مابقاش بيتجهّز. صوّر كود جديد.",
    cannotRevokeCurrent: "استخدم تسجيل الخروج عشان تقفل الجلسة اللي انت فيها.",
    referenceUsed: "رقم التحويل ده اتسجل قبل كده. راجع الرقم، أو دوّر على العملية بتاعته.",
    noCourse: "مفيش كورس تفتحه لحد دلوقتي.",
  },

  refused: {
    password: "راجع الإيميل وكلمة السر وجرّب تاني.",
    code: "الكود ده مش مظبوط. جرّب الكود الحالي.",
    recoveryCode: "الكود ده مش صح أو اتستخدم قبل كده.",
  },
} satisfies AdminErrorsDict;
