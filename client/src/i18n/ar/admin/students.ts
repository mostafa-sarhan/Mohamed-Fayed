import type { AdminStudentsDict } from "../../types";
import { counterFor } from "../../plural";

/** See ../../en/admin/students.ts — English is the source of truth. */
const count = counterFor("ar");

export const students = {
  title: "الطلاب",
  summary: (accounts: string, enrolled: string) => `${accounts} · ${enrolled} مشترك`,
  accounts: (n: number) =>
    count(n, {
      zero: "مافيش حسابات",
      one: "حساب واحد",
      two: "حسابين",
      few: "{n} حسابات",
      many: "{n} حساب",
      other: "{n} حساب",
    }),
  exportCsv: "نزّل الملف",

  filters: {
    label: "فلترة الطلاب",
    all: "الكل",
    enrolled: "مشترك",
    unpaid: "مش مشترك",
    suspended: "موقوف",
    flagged: "أجهزة كتير",
  },

  search: "دوّر بالاسم أو الإيميل",

  table: {
    student: "الطالب",
    access: "الاشتراك",
    devices: "الأجهزة",
    joined: "اشترك يوم",
    lastActive: "آخر نشاط",
    open: "افتح",
    ofLimit: (used: string, limit: string) => `${used} من ${limit}`,
  },

  loading: "بنجيب الطلاب…",
  emptyAll: "مافيش طلاب لحد دلوقتي. هيظهروا هنا أول ما حد يسجّل.",
  emptySearch: "مافيش حاجة تطابق كده. جرّب بحث أو فلتر تاني.",

  tags: {
    enrolled: "مشترك",
    unpaid: "مش مشترك",
    suspended: "موقوف",
    flagged: "أجهزة كتير",
  },

  one: {
    heading: "طالب",
    back: "كل الطلاب",
    loading: "بنحمّل…",
    notFound: "الطالب ده مش موجود",
    notFoundBody: "مافيش طالب بالعنوان ده. يمكن يكون اتشال، أو اللينك بقى قديم.",
    emailNotConfirmed: "الإيميل مش متأكد",
    joined: (day: string) => `اشترك ${day}`,
    separator: " · ",

    grantAccess: "افتح الكورس",
    resetDevices: "خرّج كل الأجهزة",
    liftSuspension: "رجّع الحساب",
    suspend: "أوقف الحساب",

    access: {
      title: "الاشتراك",
      course: "الكورس",
      status: "الحالة",
      paid: "اللي اتدفع",
      notPaid: "ماتدفعش لسه",
      method: "طريقة الدفع",
      joined: "اشترك يوم",
      byHand: "اتفتح بالإيد",
      card: "كارت",
      instapay: "إنستاباي",
      reference: (reference: string) => `رقم التحويل ${reference}`,
      removedOn: (day: string) => `الاشتراك اتشال ${day}`,
      suspendedOn: (day: string) => `موقوف ${day}`,
      suspendedNoDay: "موقوف",
      remove: "شيل الاشتراك",
    },

    devices: {
      title: "الأجهزة اللي داخل منها",
      none: "مش داخل من أي جهاز.",
      signOut: "خرّجه",
      signingOut: "بنخرّجه…",
      wasSignedOut: (label: string) => `${label} اتخرّج.`,
      wasAlreadySignedOut: (label: string) => `${label} كان متخرّج أصلًا.`,
      cooldown: (day: string) =>
        `مش هيقدر يغيّر أجهزة تاني قبل ${day}. تخريج كل أجهزته بيلغي الانتظار ده.`,
    },

    keyRush: {
      title: "مفاتيح الفيديوهات",
      body: (lessons: string, total: string, when: string) =>
        `طلب ${lessons} من ${total} في دقايق، ${when}. ` +
        "اللي بيتفرج بياخد واحد ورا التاني، فده ممكن يكون حد بيحفظ الفيديوهات. " +
        "ماتمنعش حاجة.",
      lessons: (n: number) =>
        count(n, {
          zero: "٠ دروس",
          one: "درس واحد",
          two: "درسين",
          few: "{n} دروس",
          many: "{n} درس",
          other: "{n} درس",
        }),
      total: (n: number) =>
        count(n, {
          zero: "٠ دروس",
          one: "درس واحد",
          two: "درسين",
          few: "{n} دروس",
          many: "{n} درس",
          other: "{n} درس",
        }),
    },

    activity: {
      title: (days: string) => `نشاط الأجهزة · آخر ${days}`,
      flagged: (devices: string, refused: string, days: string) =>
        `${devices} و${refused} في ${days}. يمكن الحساب ده مشترك مع حد تاني.`,
      calm: (devices: string, refused: string) => `مافيش حاجة غريبة. ${devices}، و${refused}.`,
      days: (n: number) =>
        count(n, {
          zero: "أقل من يوم",
          one: "يوم واحد",
          two: "يومين",
          few: "{n} أيام",
          many: "{n} يوم",
          other: "{n} يوم",
        }),
      devicesUsed: (n: number) =>
        count(n, {
          zero: "مافيش أجهزة",
          one: "جهاز واحد",
          two: "جهازين",
          few: "{n} أجهزة",
          many: "{n} جهاز",
          other: "{n} جهاز",
        }),
      differentDevices: (n: number) =>
        count(n, {
          zero: "مافيش أجهزة",
          one: "جهاز واحد مختلف",
          two: "جهازين مختلفين",
          few: "{n} أجهزة مختلفة",
          many: "{n} جهاز مختلف",
          other: "{n} جهاز مختلف",
        }),
      refusedSignIns: (n: number) =>
        count(n, {
          zero: "مافيش محاولات دخول مترفضة",
          one: "محاولة دخول واحدة اترفضت",
          two: "محاولتين دخول اترفضوا",
          few: "{n} محاولات دخول اترفضت",
          many: "{n} محاولة دخول اترفضت",
          other: "{n} محاولة دخول اترفضت",
        }),
      device: "الجهاز",
      when: "إمتى",
      result: "النتيجة",
      signedIn: "دخل",
      swappedIn: "اتبدّل",
      refused: "اترفض",
      cooldown: "في الانتظار",
    },
  },

  reason: {
    label: "السبب",
    onlyYou: "(انت بس اللي بتشوفه)",
    left: (n: string) => `فاضل ${n}`,
  },

  grant: {
    title: (name: string) => `افتح الكورس لـ${name}`,
    pending: "بنفتحه…",
    submit: "افتح الكورس",
    how: "فتحه إزاي؟",
    instapay: "دفع بإنستاباي",
    instapayHint: "بنسجّل العملية على حسابه.",
    free: "اشتراك مجاني",
    freeHint: "مش بنسجّل أي دفع.",
    amount: "المبلغ بالجنيه",
    amountPlaceholder: "2500",
    reference: "رقم تحويل إنستاباي",
    referencePlaceholder: "من إيصال التحويل",
    note: "ملاحظة (اختياري)",
    notePlaceholder: "ليه اتفتح له",
    done: (name: string) => `${name} بقى مشترك.`,
    money: {
      empty: "اكتب المبلغ اللي دفعه.",
      shape: "اكتب مبلغ، زي 2500 أو 2500.50.",
      zero: "اكتب مبلغ أكبر من صفر.",
      huge: "المبلغ ده كبير أوي.",
    },
  },

  removeAccess: {
    title: (name: string) => `تشيل اشتراك ${name}؟`,
    pending: "بنشيله…",
    submit: "شيل الاشتراك",
    body: "هيخسر الكورس على طول. وسجلّ الدفع هيفضل زي ما هو — شيل الاشتراك مش استرجاع فلوس.",
    placeholder: "اترجّعت له الفلوس بتحويل بنكي.",
    done: (name: string) => `${name} مابقاش مشترك.`,
  },

  resetDevices: {
    title: "تخرّج كل أجهزته؟",
    pending: "بنخرّجهم…",
    submit: "خرّج كل الأجهزة",
    body: (name: string) =>
      `${name} هيتخرّج من كل الأجهزة، وهيقدر يدخل من أجهزة جديدة على طول من غير ما يستنى سبع ` +
      "أيام. واشتراكه ومدفوعاته هيفضلوا زي ما هما.",
    done: (name: string) => `أجهزة ${name} اتخرّجت كلها.`,
  },

  suspend: {
    title: (name: string) => `توقف حساب ${name}؟`,
    liftTitle: (name: string) => `ترجّع حساب ${name}؟`,
    pending: "بنوقفه…",
    liftPending: "بنرجّعه…",
    submit: "أوقف الحساب",
    liftSubmit: "رجّع الحساب",
    body:
      "هيتخرّج من كل الأجهزة ومش هيقدر يدخل لحد ما ترجّع الحساب. وسجلّ الدفع هيفضل زي ما هو.",
    liftBody: "هيقدر يدخل تاني. واشتراكه ومدفوعاته زي ما هما — ماتشالوش أصلًا.",
    placeholder: "الحساب مشترك — 5 أجهزة في 30 يوم.",
    done: (name: string) => `حساب ${name} اتوقف واتخرّج من كل الأجهزة.`,
    liftDone: (name: string) => `${name} يقدر يدخل تاني.`,
  },

  clashes: {
    alreadyEnrolled: (name: string) => `${name} مشترك أصلًا.`,
    notEnrolled: (name: string) => `${name} مش مشترك.`,
    suspended: (name: string) => `حساب ${name} موقوف، فمش ممكن تفتح له الكورس دلوقتي.`,
    deviceGone: "الجهاز ده كان متخرّج أصلًا.",
    gone: (name: string) => `${name} مابقاش موجود.`,
  },
} satisfies AdminStudentsDict;
