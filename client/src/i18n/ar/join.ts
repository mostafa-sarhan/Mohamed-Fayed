import type { JoinDict } from "../types";

/** صفحة الانضمام. See ../en/join.ts for the shape and the rules. */
export const join = {
  meta: {
    title: "انضم للكورس",
    description: "انضم لكورس صناعة الإعلانات بالذكاء الاصطناعي. حسابك والدفع في صفحة واحدة.",
  },

  heading: "انضم للكورس.",

  account: {
    heading: "حسابك",
    passwordPlaceholder: "كلمة السر، 8 حروف على الأقل",
    haveAccount: "عندك حساب؟",
    signIn: "سجل دخول",
    joiningAs: "هتدخل الكورس بـ",
    change: "غيّر",
  },

  changeEmail: {
    heading: "صلّح إيميلك",
    email: "إيميلك الصح",
    password: "كلمة السر بتاعتك",
    save: "احفظ",
    saving: "بنحفظ…",
    cancel: "إلغاء",
    wrongPassword: "كلمة السر دي مش صح.",
    alreadyConfirmed: "الإيميل ده متأكد خلاص.",
  },

  confirm: {
    lead: "أكد إيميلك. بعتنا لينك على",
    resend: "ابعته تاني",
    sent: "اتبعت ✓",
    failed: "مااتبعتش. جرب تاني بعد شوية.",
    wrong: "الإيميل غلط؟",
    later: "كمّل، وأكده بعدين",
  },

  pay: {
    heading: "هتدفع إزاي؟",
    card: { name: "كارت بنكي", detail: "الكورس يفتح في ساعتها" },
    instapay: { name: "إنستاباي", detail: "يفتح بعد ما نتأكد من التحويل" },
    payCard: (amount: string) => `ادفع ${amount}`,
    payInstapay: "كمّل بإنستاباي",
    cardHint: "هتدفع في صفحة الدفع الآمنة. بيانات كارتك مش بتتسجل عندنا.",
    cardTooSmall: (least: string) =>
      `الدفع بالكارت لازم يكون ${least} على الأقل. الكوبون نزّل المبلغ تحت كده، يبقى ادفع بإنستاباي.`,
    cardTooSmallNoOtherWay: (least: string) =>
      `الدفع بالكارت لازم يكون ${least} على الأقل، والكوبون نزّل المبلغ تحت كده. شيل الكود، أو ابعتلنا وهنظبطها معاك.`,
    instapayHint: "هتحوّل من تطبيق إنستاباي، وتبعت صورة التحويل على واتساب.",
    waitingPayment:
      "عندك عملية دفع لسه مفتوحة، زي كود فوري. ادفعها والكورس يفتح لوحده، أو كلمنا على واتساب.",
    priceChanged: "السعر اتغير. شوفه وادوس تاني.",
    trouble: "الموضوع ماكملش، وما اتخدش منك حاجة. جرب تاني.",
    working: "ثانية واحدة…",

    whatsapp: (amount: string, email: string, code: string | null, order: string) =>
      [
        "السلام عليكم، عايز أشترك في الكورس.",
        `رقم الطلب: ${order}`,
        `المبلغ: ${amount}`,
        `الإيميل: ${email}`,
        ...(code === null ? [] : [`كود الخصم: ${code}`]),
      ].join("\n"),
  },

  waiting: {
    heading: "فاضل خطوتين.",
    transfer: (amount: string) => `حوّل ${amount} من تطبيق إنستاباي على`,
    transferNoHandle: (amount: string) =>
      `هتحوّل ${amount} من تطبيق إنستاباي. هنبعتلك العنوان على واتساب.`,
    copy: "انسخ",
    copied: "اتنسخ ✓",
    send: "ابعتلنا صورة التحويل على واتساب.",
    open: "افتح واتساب",
    after: (order: string) =>
      `لو بعتها خلاص، إحنا بنراجعها. الكورس هيفتح ويوصلك إيميل أول ما نتأكد. رقم طلبك ${order}.`,
    otherWay: "ادفع بطريقة تانية",
  },

  card: {
    title: "الكورس كامل",
    totalLabel: (amount: string) => `هتدفع ${amount}`,
    launch: (seats: string) => `لأول ${seats} مشترك، بدل`,
    instead: "بدل",
    coupon: (code: string, amount: string) => `كود ${code}: اتخصم ${amount}.`,

    codeQuestion: "معاك كود خصم؟",
    codeLabel: "كود الخصم",
    apply: "طبّق",
    applying: "بنتأكد…",
    remove: "شيله",
    rejected: "الكود ده مش شغال.",
    stopped: "الكود ده وقف، والسعر رجع زي ما كان.",
    trouble: "مقدرناش نتأكد من الكود. جرب تاني.",

    refund: (days: string, percent: string) =>
      `مش مناسب ليك؟ فلوسك ترجع خلال ${days} أيام، لو شفت أقل من ${percent}%.`,
  },

  notNow: {
    noPrice: "السعر لسه مش متحدد.",
    noPriceDetail: "ابعتلنا رسالة، وهنقولك أول ما الاشتراك يفتح.",
    closed: "الكورس مقفول للمشتركين الجدد دلوقتي.",
    closedDetail: "ابعتلنا رسالة، وهنقولك أول ما يفتح تاني.",
    settingUp: "بنجهّز الدفع دلوقتي.",
    settingUpDetail: "الاشتراك مفتوح. ابعتلنا رسالة وإحنا هنكمّل معاك.",
    unknown: "مقدرناش نحمّل السعر.",
    unknownDetail: "اتأكد من النت وجرب تاني.",
    tryAgain: "جرب تاني",
    onWhatsApp: "واتساب",
    byEmail: "إيميل",
    seeContent: "شوف محتوى الكورس",
  },

  loading: "بنحمّل السعر",
} satisfies JoinDict;
