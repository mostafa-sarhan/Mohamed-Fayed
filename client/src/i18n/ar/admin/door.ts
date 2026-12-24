import type { AdminDoorDict } from "../../types";

/** See ../../en/admin/door.ts — English is the source of truth. */
export const door = {
  login: {
    title: "ادخل على لوحة التحكم",
    subtitle: "لصاحب الكورس بس.",

    email: "الإيميل",
    emailPlaceholder: "you@example.com",
    password: "كلمة السر",
    passwordPlaceholder: "كلمة السر بتاعتك",

    checking: "بيتأكد…",
    continue: "كمّل",

    tooMany: "جربت أكواد غلط كتير. ابدأ من الأول بكلمة السر.",

    code: {
      title: "اكتب الكود",
      subtitle: (brand: string) => `افتح تطبيق المصادقة واكتب الكود بتاع ${brand}.`,
      label: "كود من 6 أرقام",
      submit: "ادخل",
      back: "\u2192 رجوع",
      useRecovery: "استخدم كود طوارئ",
    },

    recovery: {
      title: "استخدم كود طوارئ",
      subtitle: "اكتب كود من أكواد الطوارئ اللي حفظتها وانت بتجهّز لوحة التحكم. كل كود بيشتغل مرة واحدة.",
      label: "كود الطوارئ",
      placeholder: "xxxx-xxxx",
      submit: "ادخل",
      useApp: "\u2192 استخدم تطبيق المصادقة",
      lostPhone:
        "ضيّعت الموبايل؟ بعد ما تدخل، اربط موبايلك الجديد من حسابي ← الأمان. ده كمان هيديك أكواد طوارئ جديدة.",
    },
  },

  unreachable: {
    heading: "مش قادر أوصل للسيرفر",
    body: "اطمن على النت وجرّب تاني. حسابك لسه مفتوح.",
    setupBody: "اطمن على النت وجرّب تاني. اللينك بتاعك لسه شغال.",
  },

  setup: {
    title: "جهّز لوحة التحكم",
    step: (step: string, total: string) => `خطوة ${step} من ${total}`,

    expired: {
      title: "اللينك ده خلص",
      body: "اطلب لينك جديد. بيشتغل مرة واحدة، لمدة 30 دقيقة.",
      finishedLead: "خلصت خلاص؟",
      signIn: "ادخل",
    },

    password: {
      title: "اختار كلمة سر",
      subtitle: "الحساب ده بيتحكم في كل حاجة في الموقع، فاختار كلمة سر طويلة مش بتستخدمها في أي مكان تاني.",
      label: "كلمة السر",
      placeholder: (min: string) => `${min} حرف على الأقل`,
      confirmLabel: "أكّد كلمة السر",
      confirmPlaceholder: "اكتبها تاني",
      mustMatch: "لازم الكلمتين يكونوا زي بعض.",
      saving: "بيحفظ…",
      continue: "كمّل",
      note: "اللينك ده بيشتغل مرة واحدة، لمدة 30 دقيقة.",
      rules: {
        label: "شروط كلمة السر",
        longEnough: (min: string) => `${min} حرف على الأقل`,
        impersonal: "مش إيميلك ولا اسمك",
        met: "تمام: ",
        notMet: "لسه: ",
      },
    },

    authenticator: {
      title: "اربط تطبيق المصادقة",
      subtitlePhone: "ضيف الحساب ده على Google Authenticator أو Microsoft Authenticator.",
      subtitleDesktop: "هتكتب كود من 6 أرقام من التطبيق ده كل مرة تدخل فيها.",

      openApp: "افتح تطبيق المصادقة",
      copyKey: "انسخ المفتاح",
      showQr: "ورّيني الكود",

      installTitle: "نزّل تطبيق مصادقة",
      installBody: "Google Authenticator أو Microsoft Authenticator، مجاني على الآيفون والأندرويد.",
      scanTitle: "صوّر الكود ده بالتطبيق",
      cantScan: "مش عارف تصوّره؟ اكتب المفتاح ده في التطبيق:",

      enterPhone: "وبعدين اكتب الكود اللي هيظهرلك",
      enterDesktop: "اكتب الكود اللي هيظهرلك",
      codeLabel: "الكود من التطبيق",
      submit: "أكّد وكمّل",

      sheetTitle: "صوّره من موبايلك التاني",
      sheetKeyLead: "أو اكتب المفتاح ده في التطبيق",

      copyFailed: "مانسختش. اختار المفتاح وانسخه بإيدك.",

      expiredQr:
        "الكود ده خلص، وده واحد جديد. امسح الحساب القديم من تطبيق المصادقة الأول وبعدين صوّر ده " +
        "\u2014 الأكواد من الحساب القديم هتفضل مترفضة.",

      qrAlt: "كود QR لتطبيق المصادقة",
      copyShort: "انسخ",
    },

    codes: {
      title: "احفظ أكواد الطوارئ",
      subtitle:
        "لو ضيّعت موبايلك، كل كود بيدخّلك مرة واحدة. مش هنعرضهم تاني — احفظهم في مكان أمان بعيد عن الموبايل.",
      finish: "خلّصنا",
    },
  },

  recoveryCodes: {
    copyAll: "انسخهم كلهم",
    download: "نزّل ملف .txt",
    copyFailed: "مانسختش. نزّل الملف، أو اكتب الأكواد بإيدك.",
    confirm: "حفظتهم في مكان أمان. وفاهم إنهم مش هيظهروا تاني.",
    leaveWarning: "أكواد الطوارئ على الصفحة دي ومش هتظهر تاني. احفظها الأول.",
    file: {
      heading: (brand: string) => `${brand} — أكواد الطوارئ للوحة التحكم`,
      line1: "كل كود بيدخّلك مرة واحدة لو ضيّعت موبايلك.",
      line2: "احفظ الملف ده في مكان غير الموبايل.",
    },
  },
} satisfies AdminDoorDict;
