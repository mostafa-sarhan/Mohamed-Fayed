import type { CommonDict } from "../types";

export const common = {
  brand: "محمد فايد",

  titleSeparator: " — ",

  show: "إظهار",
  hide: "إخفاء",

  darkTheme: "الوضع الغامق",
  darkThemeShort: "غامق",

  languageLabel: { ar: "العربية", en: "English" },
  languageShort: { ar: "ع", en: "En" },
  languageRowLabel: "اللغة",

  notLoaded: "الصفحة ماحمّلتش.",
  tryAgain: "جرّب تاني",

  cancel: "إلغاء",
  continue: "كمل",
  back: "رجوع",
  backToTop: "ارجع لفوق",
  comingSoon: {
    title: "قريباً",
    heading: "قريباً",
    body: "كورس في صناعة الصور والفيديو بالذكاء الاصطناعي. هيفتح قريب.",
    spinnerLabel: "هيفتح قريب",
  },

  openMenu: "القائمة",
  closeMenu: "اقفل القائمة",
  mainNavLabel: "الرئيسية",
} satisfies CommonDict;
