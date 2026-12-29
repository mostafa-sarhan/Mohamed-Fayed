import type { AdminHomeDict } from "../../types";
import { counterFor } from "../../plural";

const count = counterFor("ar");

const showing = {
  zero: "مفيش ظاهرين",
  one: "واحد ظاهر",
  two: "اتنين ظاهرين",
  few: "{n} ظاهرين",
  many: "{n} ظاهرين",
  other: "{n} ظاهرين",
};

/** See ../../en/admin/home.ts — English is the source of truth. */
export const home = {
  title: "الصفحة الرئيسية",
  subtitle: "عدّل هنا وشوف التغيير جنبك. الناس بتشوفه بعد ما تحفظ.",
  notSaved: "مش محفوظ",
  loading: "بنحمّل…",
  languageTabs: "اللغة",
  somethingEmpty: "فيه خانة فاضية",
  noArabicHere: "دي الخانة العربي، ومفيهاش عربي.",

  preview: {
    title: "المعاينة",
    inArabic: "المعاينة بالعربي",
    inEnglish: "المعاينة بالإنجليزي",
    computer: "كمبيوتر",
    phone: "موبايل",
    width: "عرض المعاينة",
  },

  shown: (n: number) => count(n, showing),
  move: (name: string) => `حرّك ${name}. استخدم سهم فوق وسهم تحت.`,
  moved: (name: string, place: string) => `${name} بقى رقم ${place}.`,

  opening: {
    title: "أول الصفحة",
    note: "الفيديو التعريفي والعنوان",
    trailer: "الفيديو التعريفي",
    trailerNone: "صورة لحد ما ترفع الفيديو. أول ما ترفعه هيشتغل لوحده.",
    trailerOn: "بيشتغل لوحده من غير صوت. ضغطة عليه تشغّل الصوت.",
    upload: "ارفع الفيديو التعريفي",
    replace: "غيّر الفيديو التعريفي",
    remove: "شيله",
    still: "غيّر صورته",
    headline: "العنوان",
    headlineHint: "كل سطر لوحده",
    under: "الكلام اللي جنبه",
    joinButton: "زرار الاشتراك",
  },

  work: {
    title: "فيديوهات الشغل",
    hint: "النجمة بتحط الفيديو في المشهد الكبير، وهما 3. اسحب عشان تغير الترتيب، واضغط على صورة الفيديو عشان تغيّره.",
    add: "ارفع فيديو جديد",
    untitled: "فيديو من غير اسم",
    caption: "اسم الفيديو",
    change: (name: string) => `غيّر الفيديو: ${name}`,
    star: (name: string) => `${name}: في المشهد الكبير`,
    starred: "حط النجمة على فيديو تاني وهو هيبدّل معاه.",
    hide: (name: string) => `${name}: ظاهر. اضغط تخفيه.`,
    show: (name: string) => `${name}: مخفي. اضغط تظهره.`,
    hideStarred: "ده في المشهد الكبير. حط النجمة على غيره الأول.",
    atLeast: "لازم يفضل 3 فيديوهات على الأقل.",
    delete: (name: string) => `امسح ${name}`,
    deleteTitle: "تمسح الفيديو؟",
    deleteBody: "هيختفي من الموقع بعد ما تحفظ.",
    added: "الفيديو بقى أول واحد. اكتب اسمه بالعربي والإنجليزي.",
    lead: "الكلام اللي فوق الفيديوهات",
  },

  audiences: {
    title: "الكورس لمين",
    note: "كلمتين",
    firstHeading: "العنوان الأول",
    firstBody: "الكلام الأول",
    secondHeading: "العنوان التاني",
    secondBody: "الكلام التاني",
  },

  mentor: {
    title: "عنك",
    note: "الصورة والكلام والأرقام",
    photo: "صورتك",
    photoHint: "خلفية غامقة بتطلع أحلى",
    changePhoto: "غيّر الصورة",
    name: "الاسم",
    about: "الكلام عنك",
    firstNumber: "الرقم الأول",
    secondNumber: "الرقم التاني",
    counts: "بيعدّ إيه",
  },

  marks: {
    title: "لوجوهات العملاء",
    hint: "اضغط على اللوجو تخفيه أو تظهره. الأبيض على خلفية شفافة بيطلع أحلى.",
    add: "ضيف لوجو",
    press: (name: string) => `اظهر ${name} في الصفحة`,
    untitled: "لوجو من غير اسم",
    delete: (name: string) => `امسح ${name}`,
    deleteTitle: "تمسح اللوجو؟",
    deleteBody: "هيختفي من الموقع بعد ما تحفظ.",
  },

  questions: {
    title: "الأسئلة",
    count: (n: number) =>
      count(n, {
        zero: "مفيش أسئلة",
        one: "سؤال واحد",
        two: "سؤالين",
        few: "{n} أسئلة",
        many: "{n} سؤال",
        other: "{n} سؤال",
      }),
    number: (n: string) => `سؤال ${n}`,
    question: "السؤال",
    answer: "الإجابة",
    add: "سؤال جديد",
    delete: (name: string) => `امسح ${name}`,
    deleteTitle: "تمسح السؤال؟",
    deleteBody: "هيتمسح من العربي والإنجليزي.",
  },

  elsewhere: {
    before: "أسامي الوحدات بتيجي من ",
    course: "الكورس",
    between: "، والسعر من ",
    settings: "الإعدادات",
  },

  missing: {
    kicker: "سطر البداية",
    headline: "العنوان",
    joinButton: "زرار الاشتراك",
    mentorName: "الاسم",
    footerDescription: "وصف الفوتر",
    emptyBoth: (what: string) => `${what} فاضي في اللغتين.`,
    emptyEnglish: (what: string) => `${what} فاضي في الإنجليزي.`,
    emptyArabic: (what: string) => `${what} فاضي في العربي.`,
    boxInEnglish: "الإنجليزي فيه خانة فاضية. املاها وبعدين احفظ.",
    boxInArabic: "العربي فيه خانة فاضية. املاها وبعدين احفظ.",
    filmCaption: "فيه فيديو من غير اسم في واحدة من اللغتين.",
    filmNeedsFile: "فيه فيديو اتضاف من غير ما تختار ملفه.",
    filmFailed: "فيه فيديو ماقدرناش نقراه. غيّره أو امسحه وبعدين احفظ.",
    logoNeedsFile: "فيه لوجو اتضاف من غير ما تختار صورته.",
    questionWording: "فيه سؤال ناقص كلامه في واحدة من اللغتين.",
    sceneCount: (wanted: string, marked: string) =>
      `المشهد الكبير بياخد ${wanted} فيديوهات بالظبط، وعليهم النجمة ${marked}.`,
  },

  upload: {
    sending: (percent: string) => `بيترفع ${percent}`,
    cancel: "إلغاء",
    retry: "جرّب تاني",
    preparing: (percent: string) => `بيتجهز ${percent}. تقدر تحفظ دلوقتي.`,
    unreadable: "الفيديو ده ماقدرناش نقراه. جرّب ملف MP4.",
    wrongFilm: "اختار فيديو: MP4 أو MOV أو M4V أو WebM أو MKV.",
    wrongPicture: "اختار صورة: PNG أو JPEG أو WebP.",
    pictureTooLarge: "الصورة أكبر من 10 ميجا. اختار واحدة أصغر.",
    filmTooLarge: "الفيديو أكبر من 2 جيجا. اختار واحد أصغر.",
    noTools: "السيرفر ده لسه مايقدرش يجهز فيديوهات.",
    failed: "ماترفعش.",
    stopped: "اتوقف.",
    done: "اترفع. احفظ عشان الناس تشوفه.",
  },

  leave: {
    title: "تخرج من غير ما تحفظ؟",
    body: "فيه تعديلات في الصفحة الرئيسية ماتحفظتش. لو خرجت دلوقتي هتضيع.",
    stay: "خليني هنا",
    go: "اخرج",
  },

  saved: "اتحفظ. الناس شايفاه دلوقتي.",
  savedElsewhere: "الصفحة دي اتحفظت في مكان تاني وانت فاتحها. حمّلها تاني عشان تشوفها.",
  notSavedTryAgain: "ماتحفظش. جرّب تاني.",
} satisfies AdminHomeDict;
