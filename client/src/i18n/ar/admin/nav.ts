import { counterFor } from "../../plural";
import type { AdminNavDict } from "../../types";

const n = counterFor("ar");

/** See ../../en/admin/nav.ts — English is the source of truth. */
export const nav = {
  badge: "الأدمن",

  role: "صاحب الكورس",
  signOut: "تسجيل الخروج",

  navLabel: "لوحة التحكم",
  menuLabel: "قائمة لوحة التحكم",
  openMenu: "افتح القائمة",
  closeMenu: "اقفل القائمة",

  viewSite: "افتح الموقع \u2196",

  find: {
    label: "دوّر على طالب…",
  },

  sections: {
    site: "الموقع",
  },

  sectionNames: {
    overview: "النهارده",
    students: "الطلاب",
    payments: "المدفوعات",
    course: "الكورس",
    coupons: "الكوبونات",
    homePage: "الصفحة الرئيسية",
    settings: "الإعدادات",
    account: "حسابي",
  },

  childTitles: {
    student: "الطالب",
    lesson: "تعديل الدرس",
  },

  recoveryNotice: {
    text: (codes: number) =>
      `دخلت بكود طوارئ. ${n(codes, {
        zero: "مفيش أكواد فاضلة",
        one: "فاضل كود واحد",
        two: "فاضلين كودين",
        few: "فاضل {n} أكواد",
        many: "فاضل {n} كود",
        other: "فاضل {n} كود",
      })}.`,
    makeNew: "اعمل أكواد جديدة",
  },
} satisfies AdminNavDict;
