import type { AdminHomeDict } from "../../types";
import { counterFor } from "../../plural";

const count = counterFor("ar");

/** See ../../en/admin/home.ts — English is the source of truth. */
export const home = {
  title: "الصفحة الرئيسية",
  subtitle: "اللي الزوار بيشوفوه قبل ما يسجّلوا. باللغتين، جنب الصفحة نفسها.",
  notSaved: "ماتحفظش",
  loading: "بنحمّل…",
  preview: "الصفحة، زي ما هتبقى",
  languageTabs: "اللغة",
  nothingHere: "مافيش حاجة هنا لسه.",
  nothingInOther: "مافيش حاجة باللغة التانية لسه.",

  filmCount: (n: number) =>
    count(n, {
      zero: "مافيش أفلام",
      one: "فيلم واحد",
      two: "فيلمين",
      few: "{n} أفلام",
      many: "{n} فيلم",
      other: "{n} فيلم",
    }),
  sceneMarked: (marked: string, total: string) =>
    `المعلّم عليه ${marked} من ${total} للمشهد الغامق.`,
  sceneMustBe: (total: string) => ` الصفحة مش هتتحفظ غير لما يبقوا ${total} بالظبط.`,

  opening: {
    title: "البداية",
    kicker: "السطر اللي فوق العنوان",
    headline: "العنوان",
    headlineHint: "كل سطر في سطر. مكان الكسر قرار، مش صدفة عرض.",
    under: "السطر اللي تحته (اختياري)",
    joinButton: "زرار الاشتراك",
  },

  work: {
    title: "الشغل",
    note: (films: string) => `المشهد الغامق بيضوّي ${films}. اسحب عشان ترتّب.`,
    untitled: "فيلم من غير اسم",
    caption: "الوصف",
    showOnPage: "اظهر في الصفحة",
    inScene: "في المشهد الغامق",
  },

  mentor: {
    title: "المدرّب",
    name: "الاسم",
    nameHint: "كل سطر في سطر، زي ما التصميم بيكسره.",
    role: "بيشتغل إيه (اختياري)",
    about: "نبذة عنه (اختياري)",
  },

  marks: {
    title: "علامات العملاء",
    note: "اسحب عشان ترتّب.",
    untitled: "من غير اسم",
    whose: "العلامة بتاعة مين",
    showOnPage: "اظهر في الصفحة",
  },

  questions: {
    title: "الأسئلة",
    note: "اسحب عشان ترتّب.",
    untitled: "سؤال من غير نص",
    question: "السؤال",
    answer: "الإجابة",
    showOnPage: "اظهر في الصفحة",
  },

  footer: {
    title: "الفوتر",
    description: "الموقع ده إيه، في جملة",
  },

  missing: {
    kicker: "سطر البداية",
    headline: "العنوان",
    joinButton: "زرار الاشتراك",
    mentorName: "اسم المدرّب",
    footerDescription: "وصف الفوتر",
    emptyBoth: (what: string) => `${what} فاضي في اللغتين.`,
    emptyEnglish: (what: string) => `${what} فاضي في الإنجليزي.`,
    emptyArabic: (what: string) => `${what} فاضي في العربي.`,
    filmCaption: "في فيلم من غير وصف في واحدة من اللغتين.",
    questionWording: "في سؤال ناقص نصّه في واحدة من اللغتين.",
    sceneCount: (wanted: string, marked: string) =>
      `المشهد الغامق بيضوّي ${wanted} أفلام بالظبط؛ المعلّم عليه ${marked}.`,
  },

  savedElsewhere: "الصفحة دي اتحفظت في مكان تاني وانت فاتحها. حمّلها تاني عشان تشوفها.",
  notSavedTryAgain: "ماتحفظش. جرّب تاني.",
} satisfies AdminHomeDict;
