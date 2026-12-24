import type { AccountDict } from "../types";

export const account = {
  title: "حسابي",
  heading: "حسابك.",
  emailLabel: "الإيميل",
  signOut: "تسجيل الخروج",
  signingOut: "بنسجل خروجك…",

  carryOn: {
    label: "وقفت عند",
    lessons: (done: number, total: number) => `${done} من ${total} درس`,
    percent: (percent: number) => `${percent}%`,
    action: "كمّل الدرس",
    nothingYet: "أول الدروس في الطريق.",
  },

  notYours: {
    label: "لسه مامعاكش الكورس.",
    action: "اشترك في الكورس",
  },

  signIn: {
    heading: "الدخول",
    confirmed: "الإيميل متأكد",
    unconfirmed: "الإيميل لسه مش متأكد",
    resend: "ابعت الإيميل تاني",
    password: "كلمة السر",
    passwordDetail: "بنبعتلك لينك عشان تغيّرها.",
    changePassword: "غيّرها",
  },

  devices: {
    heading: "الأجهزة",
    detail: "حسابك شغّال على جهازين. تقدر تسجّل خروج جهاز مرة كل 7 أيام.",
  },

  payments: {
    heading: "المدفوعات",
    line: (how: string, when: string) => `${how}، ${when}`,
    card: "كارت بنكي",
    instapay: "إنستاباي",
    manual: "اتسجّل يدوي",
    none: "مفيش مدفوعات على الحساب ده لسه.",
  },

  look: {
    heading: "اللغة والمظهر",
    language: "اللغة",
    theme: "المظهر",
    light: "فاتح",
    dark: "غامق",
  },

  help: {
    heading: "محتاج مساعدة؟",
    whatsapp: "كلّمنا على واتساب",
    detail: "عن الدروس أو الدفع أو أي حاجة واقفة قدامك.",
    action: "ابعت رسالة",
  },
} satisfies AccountDict;
