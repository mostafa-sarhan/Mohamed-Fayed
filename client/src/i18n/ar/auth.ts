import type { AuthDict } from "../types";

export const auth = {
  backToSignIn: "ارجع لتسجيل الدخول",

  or: "أو بالإيميل",
  continueWithGoogle: "كمّل بحساب Google",

  panel: {
    heading: "من أول فكرة لحد أول عميل.",
    lead: "كورس صناعة الإعلانات بالذكاء الاصطناعي.",
    alt: "زجاجة عطر على ترابيزة في ضوء الغروب.",
  },

  steps: {
    label: "إنت فين",
    account: "الحساب",
    payment: "الدفع",
    course: "الكورس",
  },

  fields: {
    name: "الاسم بالكامل",
    email: "الإيميل",
    emailPlaceholder: "you@example.com",
    password: "كلمة السر",
    passwordPlaceholder: "••••••••",
    newPassword: "كلمة السر الجديدة",
    passwordMinPlaceholder: "8 حروف على الأقل",
    passwordHint: "استخدم 8 حروف على الأقل.",
    forgot: "نسيت كلمة السر؟",
  },

  validation: {
    emailRequired: "اكتب الإيميل بتاعك.",
    emailInvalid: "اكتب إيميل صحيح.",
    passwordRequired: "اكتب كلمة السر.",
    passwordTooShort: "استخدم 8 حروف على الأقل.",
    passwordTooLong: "استخدم 128 حرف على الأكثر.",
  },

  signIn: {
    title: "تسجيل الدخول",
    heading: "أهلًا بيك تاني.",
    subheading: "سجل دخولك وكمّل من مكان ما وقفت.",
    submit: "تسجيل الدخول",
    pending: "بنسجل دخولك…",
    noAccount: "أول مرة هنا؟",
    createAccount: "اعمل حساب",
  },

  signUp: {
    title: "إنشاء حساب",
    heading: "اعمل حسابك.",
    subheading: "دقيقة واحدة، وبعدها الدفع على طول.",
    submit: "اعمل الحساب",
    pending: "بنعمل الحساب…",
    signInInstead: "سجل دخولك بدل كده",
    haveAccount: "عندك حساب بالفعل؟",
    signIn: "تسجيل الدخول",
    termsLead: "بإنشاء الحساب إنت موافق على",
    termsAnd: "و",
    termsTail: ".",
    terms: "شروط الاستخدام",
    privacy: "سياسة الخصوصية",
  },

  forgot: {
    title: "نسيت كلمة السر",
    heading: "نسيت كلمة السر؟",
    subheading: "اكتب الإيميل اللي سجلت بيه وهنبعتلك لينك تختار منه كلمة سر جديدة.",
    submit: "ابعت لينك",
    pending: "بنبعت…",
    sentHeading: "بص على إيميلك",
    sentLead: "لو في حساب على",
    sentTail: "هيوصلك لينك خلال دقايق. اللينك شغال 30 دقيقة.",
    note: "مش لاقيه؟ بص في الـ spam، أو اتأكد إنك كتبت الإيميل اللي سجلت بيه.",
    resend: "ابعت اللينك تاني",
    resendIn: (seconds: string) => `ابعت تاني بعد ${seconds} ثانية`,
  },

  reset: {
    title: "اختار كلمة سر جديدة",
    heading: "اختار كلمة سر جديدة",
    forLead: "لحساب",
    subheading: "هنسجل خروجك من كل أجهزتك.",
    submit: "احفظ كلمة السر",
    pending: "بنحفظ…",
    doneHeading: "اتغيرت كلمة السر",
    doneSubheading: "سجلنا خروجك من كل أجهزتك. سجل دخولك بكلمة السر الجديدة.",
    doneAction: "تسجيل الدخول",
    expiredHeading: "اللينك ده انتهى",
    expiredSubheading: "لينكات تغيير كلمة السر شغالة 30 دقيقة ومرة واحدة بس. اطلب لينك جديد واستخدمه على طول.",
    expiredAction: "ابعت لينك جديد",
  },

  confirm: {
    title: "شوف إيميلك",
    heading: "شوف إيميلك.",
    sentTo: "بعتنا رسالة تأكيد على",
    mail: {
      from: "محمد فايد",
      when: "دلوقتي",
      subject: "أكد إيميلك وكمّل",
      body: "ضغطة واحدة، وهنرجعك لصفحة الدفع.",
      action: "أكد الإيميل",
    },
    checking: "مستنيينك تأكد…",
    resend: "مفيش حاجة وصلت؟ ابعت تاني.",
    resendIn: (seconds: string) => `مفيش حاجة وصلت؟ ابعت تاني بعد ${seconds} ثانية.`,
    resent: "اتبعت. شوف الوارد، وشوف الـ Spam كمان.",
    resendFailed: "مابعتش. جرب تاني بعد شوية.",
    wrongEmail: "الإيميل غلط؟",
    confirmed: "اتأكد — بناخدك دلوقتي.",
  },

  verify: {
    title: "تأكيد الإيميل",
    working: "بنأكد الإيميل…",
    doneHeading: "الإيميل اتأكد",
    doneLead: "شكراً،",
    doneTail: "اتأكد. تقدر تشترك في الكورس دلوقتي.",
    expiredHeading: "اللينك ده مابقاش شغال",
    expiredSubheading: "لينكات التأكيد شغالة 24 ساعة ومرة واحدة بس. ابعت لنفسك لينك جديد.",
    resend: "ابعت لينك جديد",
    resentIn: (seconds: string) => `اتبعت — جرب تاني بعد ${seconds} ثانية`,
    goToSite: "روح للموقع",
  },

  confirmBar: {
    lead: "أكد إيميلك. بعتنا لينك على",
    tail: ".",
    spam: "مش لاقيه في الوارد؟ بص في الـ Spam.",
    resend: "ابعت اللينك تاني",
    sent: "اتبعت ✓",
    tryLater: "جرب بعدين",
    failed: "مااتبعتش",
  },

  spamNotice: {
    title: "بعتنالك إيميل التأكيد",
    sentTo: "اتبعت على",
    /* The owner's words, with his own quotation marks: the phrase in them is
       the button Gmail and Outlook actually print, so it is read and pressed
       rather than interpreted. */
    body:
      'افتح الإيميل ودوس على اللينك. لو مش لاقيه في الوارد، افتح الـ Spam ودوس ' +
      '"ليس رسالة غير مرغوب فيها" عشان رسايلنا توصلك بعد كده.',
    understood: "تمام، فهمت",
    resend: "ابعته تاني",
    sent: "اتبعت ✓",
    failed: "مااتبعتش. جرب تاني بعد شوية.",
    wrong: "الإيميل غلط؟",
  },
} satisfies AuthDict;
