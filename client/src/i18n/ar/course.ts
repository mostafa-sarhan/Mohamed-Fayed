import type { CourseDict } from "../types";

/**
 * The course page in Arabic.
 *
 * Egyptian, the way the rest of the site is written and the way the designs
 * are worded — not formal standard Arabic, which on this page would read like
 * a bank. `satisfies CourseDict` at the bottom is what keeps it in step with
 * English: a line missing here, or one left behind after English dropped it,
 * stops the typecheck.
 *
 * Arabic counts in more than two shapes, so the sentences that take a number
 * say it in the right one: one lesson is درس, two are درسين, three to ten take
 * the plural دروس, and eleven and up go back to the singular. The design's own
 * wording is kept wherever it has one.
 */
/**
 * Counting in Arabic, which has four forms where English has two.
 *
 * One is the bare noun, two is the dual, three to ten takes the plural with
 * the figure in front, and from eleven up it goes back to the singular. A
 * sentence built the English way reads as broken Arabic — "5 درس" — and the
 * figure is usually the most-read thing on the line, so it is worth the four
 * cases rather than a plural that is right a third of the time.
 *
 * The figure comes in already formatted by `Intl`; the count beside it is
 * only ever used to choose, never printed.
 */
type Forms = { one: string; two: string; few: string; many: string };

const MODULE: Forms = { one: "وحدة واحدة", two: "وحدتين", few: "وحدات", many: "وحدة" };
const LESSON: Forms = { one: "درس واحد", two: "درسين", few: "دروس", many: "درس" };
const HOUR: Forms = { one: "ساعة", two: "ساعتين", few: "ساعات", many: "ساعة" };
const MINUTE: Forms = { one: "دقيقة", two: "دقيقتين", few: "دقائق", many: "دقيقة" };

function counted(count: number, formatted: string, forms: Forms): string {
  // One and two name themselves in Arabic; the figure would be redundant.
  if (count === 1) return forms.one;
  if (count === 2) return forms.two;
  if (count >= 3 && count <= 10) return `${formatted} ${forms.few}`;
  return `${formatted} ${forms.many}`;
}

export const course = {
  meta: {
    title: "الكورس",
    description:
      "اتفرج على دروس من الكورس مجانًا، وشوف كل اللي جواه، واشترك من الصفحة دي.",
  },

  title: "كورس صناعة الإعلانات بالذكاء الاصطناعي",
  lead: "من أول برومبت لحد إعلان كامل تقدمه لعميل.",

  freeLessons: (count: number, formatted: string) => {
    if (count === 1) return "اتفرج على درس مجانًا قبل ما تدفع.";
    if (count === 2) return "اتفرج على درسين مجانًا قبل ما تدفع.";
    if (count <= 10) return `اتفرج على ${formatted} دروس مجانًا قبل ما تدفع.`;
    return `اتفرج على ${formatted} درس مجانًا قبل ما تدفع.`;
  },

  join: "انضم للكورس",
  continueLearning: "كمّل التعلم",

  doors: {
    label: "اتفرج مجانًا",
    free: "درس مجاني",
    freeAnd: (length: string) => `درس مجاني، ${length}`,
    play: "تشغيل",
    pause: "إيقاف مؤقت",
    seek: "مكان الفيديو",
    trailer: "نظرة على الكورس",
    trailerLabel: "نظرة على الكورس",
    trailerName: "نظرة على الكورس",
    trailerNote: "دقيقة عن اللي جوه",
    trailerPlay: "شغّل الإعلان",
    trailerAlt: "لقطة من الكورس",
    moreInside: (count: number, formatted: string) => {
      if (count === 1) return "عجبك الدرس؟ لسه في درس تاني جوه.";
      if (count === 2) return "عجبك الدرس؟ لسه في درسين تانيين جوه.";
      if (count <= 10) return `عجبك الدرس؟ لسه في ${formatted} دروس تانية جوه.`;
      return `عجبك الدرس؟ لسه في ${formatted} درس تاني جوه.`;
    },
    moreInsidePlain: "عجبك الدرس؟ باقي الكورس كله جوه.",
    watchAgain: "شوفه تاني",
    trouble: "الدرس ده مش هيشتغل على المتصفح ده.",
  },

  way: {
    heading: "رحلتك في الكورس.",
    summary: (
      modules: number,
      modulesText: string,
      lessons: number,
      lessonsText: string,
      time: string,
    ) => `${counted(modules, modulesText, MODULE)}، ${counted(lessons, lessonsText, LESSON)}، ${time} من الشرح.`,
    summaryModulesOnly: (modules: number, modulesText: string) =>
      `${counted(modules, modulesText, MODULE)}.`,
    hoursAndMinutes: (hours: number, hoursText: string, minutes: number, minutesText: string) =>
      `${counted(hours, hoursText, HOUR)} و${counted(minutes, minutesText, MINUTE)}`,
    hours: (hours: number, hoursText: string) => counted(hours, hoursText, HOUR),
    minutes: (minutes: number, minutesText: string) => counted(minutes, minutesText, MINUTE),
    watch: "اتفرج",
    locked: "ضمن الكورس المدفوع",
    free: "مجاني",
    showAll: (formatted: string) => `اعرض كل الـ${formatted}`,
    showFewer: "اعرض أقل",
    progressLabel: "وصلت فين في الوحدات",
    moduleLabel: (number: string, title: string) => `الوحدة ${number}: ${title}`,
  },

  pay: {
    heading: "هتدفع كام؟",
    totalLabel: (amount: string) => `الإجمالي: ${amount}`,

    full: "الكورس كامل",
    launch: (seats: string) => `خصم الإطلاق لأول ${seats} مشترك`,
    couponLine: (code: string) => `كود ${code}`,

    couponLabel: "كود خصم",
    apply: "طبّق",
    applying: "بنتأكد…",
    remove: "شيل الكود",
    applied: "الكود اشتغل.",
    rejected: "الكود ده مش شغال.",
    stopped: "الكود ده وقف، والسعر رجع زي ما كان.",
    trouble: "مقدرناش نتأكد من الكود. جرب تاني.",
    priceChanged: "السعر اتغير. شوفه وادوس تاني.",

    includes: [
      "كل الدروس المسجلة",
      "شرح مشاريع حقيقية",
      "وصول مدى الحياة",
      "فيدباك مدى الحياة على واتساب",
      "مجتمع إبداعي خاص",
    ],

    howLabel: "طريقة الدفع",
    card: { name: "كارت بنكي", detail: "الكورس يتفتح في ساعتها." },
    instapay: { name: "إنستاباي", detail: "يتفتح بعد ما نراجع التحويل." },

    createAccount: "اعمل حساب وكمّل الدفع",
    confirmFirst: "أكّد إيميلك الأول",
    payCard: (amount: string) => `ادفع ${amount}`,
    payInstapay: "كمّل على واتساب",

    hint: "بتدفع مرة واحدة بس، والكورس معاك مدى الحياة.",
    opensOn: "الكورس هيتفتح على",

    closed: "الكورس مقفول للمشتركين الجدد دلوقتي.",
    closedDetail: "تابعنا وهنقولك أول ما يفتح تاني.",

    settingUp: "بنجهّز الدفع دلوقتي.",
    settingUpDetail: "الاشتراك مفتوح — ابعتلنا رسالة وإحنا هنكمّل معاك.",
    reachUs: "كلّمنا",
    onWhatsApp: "واتساب",
    byEmail: "إيميل",
    settingUpNoContact: "الاشتراك مفتوح — الدفع هيفتح هنا قريب.",

    noPrice: "السعر لسه مش متحدد.",

    whatsapp: (amount: string, email: string, code: string | null, order: string) =>
      [
        "السلام عليكم، عايز أشترك في الكورس.",
        `رقم الطلب: ${order}`,
        `المبلغ: ${amount}`,
        `الإيميل: ${email}`,
        ...(code === null ? [] : [`كود الخصم: ${code}`]),
      ].join("\n"),
    waiting: {
      heading: "تحويلك وصلنا.",
      detail: (order: string) =>
        `بنراجعه على الحساب. رقم الطلب ${order}. ` +
        "هيوصلك إيميل أول ما الكورس يفتح.",
      again: "افتح واتساب تاني",
    },
  },

  bar: {
    name: "كورس صناعة الإعلانات بالذكاء الاصطناعي",
  },

  enrolled: {
    heading: "الكورس معاك.",
    detail: "كمّل من حيث ما وقفت.",
  },
} satisfies CourseDict;
