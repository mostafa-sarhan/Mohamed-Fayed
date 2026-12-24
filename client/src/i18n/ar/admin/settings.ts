import type { AdminSettingsDict } from "../../types";
import { counterFor } from "../../plural";

/** See ../../en/admin/settings.ts — English is the source of truth. */
const count = counterFor("ar");

export const settings = {
  title: "الإعدادات",
  subtitle: "السعر، وعرض الإطلاق، وبيانات التواصل، والدفع.",
  loading: "بنحمّل…",
  saved: "اتحفظ.",
  failed: "ماتحفظش. جرّب تاني.",

  price: {
    title: "السعر وعرض الإطلاق",
    description: "مكان واحد للسعر. الموقع وصفحة الدفع والكوبونات كلهم بيقروه من هنا.",
    fullPrice: "السعر الكامل",
    egp: "جنيه",
    offer: "عرض الإطلاق",
    offerHint: "بيظهّر الشريط الأخضر والسعر الأقل.",
    offerPrice: "سعر العرض",
    forTheFirst: "لأول",
    studentsSuffix: "طالب",

    running: (price: string, left: string, total: string) =>
      `الطلاب بيدفعوا ${price} — فاضل ${left} من ${total} مكان.`,
    plain: (price: string) => `الطلاب بيدفعوا ${price}.`,
    soldOut: (price: string) => `الأماكن خلصت، فالطلاب رجعوا يدفعوا ${price} تاني.`,

    badPrice: "السعر الكامل رقم صحيح بالجنيه.",
    badOfferPrice: "سعر العرض رقم صحيح بالجنيه.",
    offerTooHigh: "سعر العرض لازم يكون أقل من السعر الكامل.",
    badSeats: "العرض لازم يغطي مكان واحد على الأقل.",
  },

  contact: {
    title: "واتساب والإيميل والعنوان",
    description: "الطلاب بيوصلوا لك منين.",
    whatsapp: "رقم الواتساب",
    whatsappPlaceholder: "+20 10 1234 5678",
    whatsappHint: "رقم بس، من غير لينك. لو رقم مصري اكتبه عادي زي 01012345678.",
    badWhatsapp: "رقم الواتساب مش مظبوط. اكتب الرقم بس، زي 01012345678.",
    email: "إيميل الدعم",
    emailPlaceholder: "hello@yourdomain.com",
    addressEn: "العنوان بالإنجليزي",
    addressAr: "العنوان بالعربي",
    addressHint: "اختياري. لو سيبته فاضي مش هيظهر في صفحة اللغة دي.",
  },

  instapay: {
    title: "إنستاباي",
    description: "بيظهر للطالب في صفحة الدفع عشان يحوّل عليه.",
    address: "عنوان إنستاباي",
    addressPlaceholder: "name@instapay",
    replyTime: "عادةً بترد في",
    replyTimeHint: "وعد مش هتقدر تنفّذه أوحش من مافيش وعد، فواحد من دول هو «ماتظهرش مدة».",
    fewHours: "كام ساعة",
    within24: "خلال 24 ساعة",
    noTime: "ماتظهرش مدة",
  },

  socials: {
    title: "لينكات السوشيال",
    description: "اللي فاضي بيتخفي من الفوتر.",
    badUrls: (names: string) => `${names} لازم يكون عنوان كامل بيبدأ بـ https://، أو فاضي.`,
    and: " و",
  },

  open: {
    title: "مفتوح ولا مقفول",
    description: "عشان توقف شوية من غير ما تقفل الموقع.",
    joining: "الطلاب الجداد يقدروا يشتركوا",
    joiningHint: "لما يكون مقفول، أزرار الاشتراك بتقول إن الكورس مقفول.",
    card: "الدفع بالكارت",
    cardHint: "لما يكون مقفول، إنستاباي بس اللي بيظهر.",
    instapay: "إنستاباي",
    instapayHint: "لما يكون مقفول، الكارت بس اللي بيظهر.",
    noWayToPay: "لو الاتنين مقفولين مافيش طريقة للدفع، وأزرار الاشتراك هتقول إن الكورس مقفول.",
  },

  saveContact: "احفظ بيانات التواصل",

  places: (n: number) =>
    count(n, {
      zero: "مافيش أماكن",
      one: "مكان واحد",
      two: "مكانين",
      few: "{n} أماكن",
      many: "{n} مكان",
      other: "{n} مكان",
    }),
} satisfies AdminSettingsDict;
