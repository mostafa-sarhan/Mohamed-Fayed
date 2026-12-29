import type { NavDict } from "../types";

export const nav = {
  offer: {
    lead: (price: string) => `عرض الإطلاق: ${price} بدل`,
    tail: (seats: string) => `لأول ${seats} مشترك`,
  },

  /** "4,000 جنيه" — the currency follows the amount in Arabic. */
  money: (amount: string) => `${amount} جنيه`,

  whatsapp: {
    label: "كلمنا على واتساب",
    message: "السلام عليكم، عندي سؤال عن الكورس.",
  },

  links: {
    curriculum: "محتوى البرنامج",
    gallery: "معرض الأعمال",
    instructor: "المدرب",
    pricing: "السعر",
    faq: "الأسئلة",
  },

  curriculum: {
    summary: (count: string) => `${count} وحدات من الأساسيات لحد أول عميل`,
    seeAll: "شوف المحتوى كامل",
    seeContent: "شوف المحتوى كامل",
  },

  signIn: "تسجيل الدخول",
  enrol: "سجل الآن",
  continueLearning: "كمّل التعلم",

  account: {
    label: "حسابي",
    signedInAs: "داخل بحساب",
    signOut: "تسجيل الخروج",
  },

  footer: {
    description: "اتعلم صناعة الإعلانات بالذكاء الاصطناعي، من أول فكرة لحد أول عميل.",
    columns: {
      course: "الكورس",
      help: "المساعدة",
      legal: "السياسات",
    },
    course: {
      curriculum: "المحتوى",
      gallery: "معرض الأعمال",
      instructor: "المدرب",
      pricing: "السعر",
    },
    help: {
      faq: "الأسئلة الشائعة",
      contact: "تواصل معانا",
      signIn: "تسجيل الدخول",
    },
    legal: {
      privacy: "سياسة الخصوصية",
      terms: "شروط الاستخدام",
      refund: "سياسة الاسترجاع",
    },
    socials: {
      whatsapp: "واتساب",
      email: "إيميل",
      instagram: "إنستجرام",
      tiktok: "تيك توك",
      youtube: "يوتيوب",
      facebook: "فيسبوك",
    },
    credit: {
      label: "تصميم وتطوير",
      studio: "Sarhan Tech",
    },
    copyright: (year: string, brand: string) => `© ${year} ${brand}. كل الحقوق محفوظة.`,
  },
} satisfies NavDict;
