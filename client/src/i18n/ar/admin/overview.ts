import type { AdminOverviewDict } from "../../types";
import { counterFor } from "../../plural";

/** See ../../en/admin/overview.ts — English is the source of truth. */
const count = counterFor("ar");

export const overview = {
  loading: "بنحمّل…",

  took: (money: string, month: string, students: string) =>
    `الكورس جاب ${money} في ${month}، من ${students}.`,
  firstDay: "لسه مافيش مبيعات. الموقع شغّال، وأول اشتراك هيظهر هنا.",
  students: (n: number) =>
    count(n, {
      zero: "مافيش مشتركين",
      one: "مشترك واحد",
      two: "مشتركين",
      few: "{n} مشتركين",
      many: "{n} مشترك",
      other: "{n} مشترك",
    }),

  month: {
    title: (month: string) => `اشتراكات ${month}`,
    key: "كل مربع مشترك.",
    fortnight: "آخر أسبوعين",
    dayLabel: (day: string, students: string, money: string) => `${day}: ${students}، ${money}`,
    nobody: (day: string) => `${day}: محدش`,
    today: "النهارده",
    more: (n: number) =>
      count(n, {
        zero: "ومحدش غيرهم",
        one: "وواحد كمان",
        two: "واتنين كمان",
        few: "و{n} كمان",
        many: "و{n} كمان",
        other: "و{n} كمان",
      }),
  },

  waiting: {
    title: "مستني منك",
    nothing: "مفيش حاجة مستنياك. كله تمام.",
    transfers: {
      title: (n: number) =>
        count(n, {
          zero: "مفيش تحويلات",
          one: "تحويل إنستاباي مستني تراجعه",
          two: "تحويلين إنستاباي مستنيين تراجعهم",
          few: "{n} تحويلات إنستاباي مستنيين تراجعهم",
          many: "{n} تحويل إنستاباي مستنيين تراجعهم",
          other: "{n} تحويل إنستاباي مستنيين تراجعهم",
        }),
      body: "اتأكد إن الفلوس وصلت حسابك، وبعدين افتح الكورس.",
      action: "راجعهم",
    },
    lessonsWithoutVideo: {
      title: (lessons: string) => `${lessons} من غير فيديو`,
      body: "الطلاب مش شايفينهم لحد ما الفيديو يترفع.",
      action: "ارفع الفيديوهات",
    },
    lessons: (n: number) =>
      count(n, {
        zero: "مافيش دروس",
        one: "درس",
        two: "درسين",
        few: "{n} دروس",
        many: "{n} درس",
        other: "{n} درس",
      }),
    modulesWithoutTitle: {
      title: (modules: string) => `${modules} من غير اسم`,
      body: "مش هتظهر في صفحة الكورس لحد ما تكتبه.",
      action: "اكتب الاسم",
    },
    modules: (n: number) =>
      count(n, {
        zero: "مافيش وحدات",
        one: "وحدة",
        two: "وحدتين",
        few: "{n} وحدات",
        many: "{n} وحدة",
        other: "{n} وحدة",
      }),
    noWhatsappNumber: {
      title: "رقم الواتساب فاضي",
      body: "الطالب مش هيعرف يبعتلك إيصال إنستاباي.",
      action: "ضيفه",
    },
    noPrice: {
      title: "الكورس من غير سعر",
      body: "محدش هيقدر يشتريه لحد ما يبقى ليه سعر.",
      action: "حط السعر",
    },
    courseUnpublished: {
      title: "الكورس مخفي",
      body: "مرفوع من على الموقع، ومحدش جديد يقدر يشتريه.",
      action: "افتح الكورس",
    },
    flaggedStudents: {
      title: (students: string) => `${students} على أجهزة كتير`,
      body: "الحساب اللي على العدد ده من الأجهزة بيبقى متشارك غالبًا.",
      action: "بصّ عليهم",
    },
  },

  seats: {
    title: "عرض الإطلاق",
    left: (seats: string, price: string) => `باقي ${seats} بسعر ${price}`,
    then: (price: string) => `بعدها السعر يرجع ${price}`,
    soldOut: (price: string) => `العرض خلص. السعر رجع ${price}.`,
    taken: (taken: string, total: string) => `اتاخد ${taken} من ${total}`,
    seats: (n: number) =>
      count(n, {
        zero: "مافيش أماكن",
        one: "مكان واحد",
        two: "مكانين",
        few: "{n} أماكن",
        many: "{n} مكان",
        other: "{n} مكان",
      }),
  },
} satisfies AdminOverviewDict;
