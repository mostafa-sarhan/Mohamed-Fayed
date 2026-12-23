import type { ErrorsDict } from "../types";

export const errors = {
  generic: "حصلت مشكلة. جرب تاني.",

  banners: {
    invalidCredentials: "الإيميل أو كلمة السر غلط. راجعهم وجرب تاني.",
    registrationClosed: "التسجيل مقفول دلوقتي.",
    accountSuspended: "الحساب ده موقوف. كلمنا على واتساب.",
    rateLimited: "محاولات كتير. جرب تاني بعد شوية دقايق.",
    googleTokenInvalid: "الدخول بجوجل مااشتغلش. جرب تاني أو استخدم الإيميل.",
  },

  emailTaken: "في حساب بالإيميل ده بالفعل.",

  fields: {
    name: "استخدم من حرفين لـ 80 حرف.",
    email: "اكتب إيميل صحيح.",
    password: "استخدم من 8 لـ 128 حرف.",
  },

  devices: {
    challengeExpired: "الوقت خلص. سجل دخولك تاني.",
    useLogout: "استخدم زر تسجيل الخروج عشان تقفل الجلسة على الجهاز ده.",
    notFound: "الجهاز ده مسجل خروج بالفعل.",
    whatsappHelp: "كلمنا على واتساب لو محتاج مساعدة.",
    cooldownOn: (date: string) => `تقدر تغير أجهزتك تاني يوم ${date}.`,
    cooldownSoon: "تقدر تغير أجهزتك تاني بعد كام يوم.",
  },
} satisfies ErrorsDict;
