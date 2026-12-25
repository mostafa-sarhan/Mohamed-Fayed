import type { LearnDict } from "../types";

export const learn = {
  title: "الكورس",
  progress: (percent: number) => `${percent}% خلصت`,
  lessonsDone: (done: number, total: number) => `${done} من ${total} درس`,
  contents: "محتوى الكورس",
  moduleLabel: (number: string, done: number, total: number) =>
    `الوحدة ${number}، ${done} من ${total}`,
  myAccount: "حسابي",

  lesson: {
    about: "عن الدرس ده",
    files: "ملفات الدرس",
    previous: "السابق",
    backToCourse: "ارجع للكورس",
    next: "التالي",
    markFinished: "علّم إنه خلص",
    markUnfinished: "خلص",
    saving: "بنحفظ…",
    help: "محتاج مساعدة؟",
    welcome: "أهلًا بيك. ده أول درس ليك.",
  },

  player: {
    label: "فيديو الدرس",
    play: "تشغيل",
    pause: "إيقاف",
    seek: "مكانك في الفيديو",
    speed: "السرعة",
    quality: "الجودة",
    auto: "تلقائي",
    mute: "كتم الصوت",
    unmute: "تشغيل الصوت",
    fullScreen: "ملء الشاشة",
    exitFullScreen: "خروج من ملء الشاشة",
  },

  trouble: {
    retry: "جرّب تاني",
    network: {
      title: "الفيديو وقف عن التحميل.",
      detail: "مكانك متسجّل. اطمن على النت وجرّب تاني.",
    },
    format: {
      title: "المتصفح ده مش قادر يشغّل الفيديو.",
      detail: "جرّب متصفح تاني، أو افتح الكورس من الموبايل.",
    },
    access: {
      title: "الكورس مش مفتوح على الحساب ده.",
      detail: "لو شايف إن في غلط، ابعتلنا وهنشوف الموضوع.",
    },
  },

  empty: {
    title: "أول الدروس في الطريق.",
    detail: "مفيش حاجة جاهزة للمشاهدة لسه. أول ما تبقى جاهزة هنبعتلك إيميل.",
  },

  notEnrolled: {
    title: "لسه مامعاكش الكورس.",
    detail: "اشترك في الكورس عشان تتفرج على الدروس.",
    action: "اشترك في الكورس",
  },
} satisfies LearnDict;
