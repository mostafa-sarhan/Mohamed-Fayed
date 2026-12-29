import type { AdminLessonDict } from "../../types";
import { counterFor } from "../../plural";

/** See ../../en/admin/lesson.ts — English is the source of truth. */
const count = counterFor("ar");

export const lesson = {
  heading: "درس",
  loading: "بنحمّل…",
  notFound: "الدرس ده مش موجود",
  notFoundBody: "مافيش درس بالعنوان ده. يمكن يكون اتمسح، أو اللينك بقى قديم.",
  backLabel: "ارجع للكورس",
  back: "→ الكورس",

  where: (moduleNumber: string, moduleTitle: string, lessonNumber: string) =>
    `الوحدة ${moduleNumber} · ${moduleTitle} · الدرس ${lessonNumber}`,

  deleteLesson: "امسح الدرس",
  saveChanges: "احفظ التعديلات",
  saved: "اتحفظ.",
  notSaved: "ماتحفظش.",
  notSavedSwitch: "ماتحفظش، فالمفتاح زي ما كان.",
  didntWork: "ماشتغلش.",
  needsTitle: "الدرس محتاج اسم.",

  title: "الاسم",
  description: "الطالب هيتعلّم إيه",
  optional: "(اختياري)",
  module: "الوحدة",
  movingIt: "لو نقلته هيتحط في آخر الوحدة دي.",

  published: "ظاهر",
  publishedNote: "الطلاب هيشوفوا الدرس ده أول ما الفيديو بتاعه يبقى جاهز.",
  isPublished: "بقى ظاهر.",
  isHidden: "بقى مخفي عن الطلاب.",
  freePreview: "درس مجاني",
  freePreviewNote: "أي حد يقدر يتفرج على الدرس ده قبل ما يدفع.",
  previewOn: "الدرس بقى مجاني.",
  previewOff: "الدرس مابقاش مجاني.",

  hidden: {
    unpublished: "الطلاب مش شايفين الدرس ده عشان مخفي.",
    no_video:
      "الطلاب مش شايفين الدرس ده لسه: مافيش فيديو. تنشره دلوقتي عادي — هيظهر أول ما الفيديو " +
      "يبقى جاهز.",
    video_not_ready: "الطلاب مش شايفين الدرس ده لسه: الفيديو بتاعه لسه بيتجهز.",
  },

  leave: {
    unsavedTitle: "تمشي من غير ما تحفظ؟",
    uploadingTitle: "تمشي والملف لسه بيترفع؟",
    stay: "خليني هنا",
    go: "امشي",
    unsavedBody: "الدرس ده فيه تعديلات ماتحفظتش. لو مشيت دلوقتي هتروح.",
    uploadingBody: (name: string) => `${name} لسه ماخلّصش رفع. لو مشيت دلوقتي هيتلغي، ومافيش حاجة هتتحفظ.`,
    closingTab: "في فيديو لسه بيترفع. لو قفلت التاب ده هيقف.",
  },

  files: {
    title: "ملفات الدرس",
    add: "ضيف ملف",
    choose: "اختار ملف تضيفه للدرس ده",
    full: (most: string) => `الدرس ده فيه أكبر عدد ملفات ينفع (${most}). شيل واحد عشان تضيف تاني.`,
    uploadingLabel: (name: string) => `بنرفع ${name}`,
    remove: "شيل",
    removeFile: (title: string) => `شيل ${title}`,
    added: (name: string) => `${name} اتضاف.`,
    removed: (title: string) => `${title} اتشال.`,
    notRemoved: "الملف ده ماتشالش.",
    empty: "مافيش حاجة لسه. أوراق عمل، قوالب برومبت، ملفات مرجعية — أي حاجة الطالب يقدر ينزّلها.",

    failures: {
      tooLarge: (name: string, mb: string) => `${name} أكبر من ${mb} ميجا، وده أكبر حجم للملف.`,
      typeRefused: (name: string, allowed: string) =>
        `${name} مش نوع ملف ينفع يتدّي للطلاب. المسموح: ${allowed}.`,
      contentMismatch: (name: string) => `${name} مش فعلًا نوع الملف اللي اسمه بيقوله.`,
      tooMany: (most: string) => `الدرس ده فيه ${most} ملفات أصلًا، وده أكبر عدد ينفع.`,
      noName: "الملف ده مالوش اسم السيرفر يقدر يقراه.",
      lessonGone: "الدرس ده مابقاش موجود، فالملف ماتحفظش.",
      cancelled: (name: string) => `${name} اتلغى.`,
      unreachable: (name: string) => `${name} مارفعش — السيرفر مارجعش رد.`,
      generic: (name: string) => `${name} مارفعش.`,
    },
  },

  video: {
    title: "الفيديو",
    choose: "اختار ملف فيديو",
    dragHere: "اسحب فيديو هنا",
    formats: "MP4 أو MOV أو M4V أو WebM أو MKV.",
    chooseFile: "اختار ملف",
    replace: "غيّره",
    removeVideo: "شيل الفيديو",
    removed: "الفيديو اتشال.",
    yourVideo: "الفيديو بتاعك",
    playerLabel: (title: string) => `فيديو ${title}`,
    noPlayer: "المتصفح بتاعك مش قادر يشغّل الفيديو ده.",
    cannotPlay: "الفيديو ده ماشتغلش على المتصفح ده.",
    stillPlayingLabel: (title: string) => `الفيديو اللي على ${title} دلوقتي`,
    stillPlaying: "الطلاب لسه بيتفرجوا على الفيديو اللي على الدرس دلوقتي. هيفضل لحد ما الجديد يجهز.",

    notAVideo: (name: string) => `${name} مش نوع فيديو الموقع ده يقدر يجهّزه.`,
    partWay: (name: string) =>
      `الدرس ده في نصّ رفع «${name}». اختار نفس الملف عشان تكمّل، أو الغيه الأول.`,

    paused: "واقف",
    reconnecting: "بيحاول يوصل تاني",
    uploadFailed: "الرفع فشل",

    keepTabOpen: "سيب التاب ده مفتوح لحد ما يخلّص.",
    nothingLost: (why: string) => `${why} مافيش حاجة ضاعت — هيكمّل من هنا.`,
    retrying: (seconds: string, attempt: string) =>
      `الاتصال اتقطع. بنحاول تاني بعد ${seconds} ثانية (المحاولة ${attempt}).`,
    preparing: "بنجهّزه للمشاهدة. تقدر تسيب الصفحة دي؛ هيكمّل لوحده.",
    couldNotPrepare: "الفيديو ده ماتجهّزش.",
    resume: "كمّل",
    tryAgain: "جرّب تاني",
    clear: "امسح",
    cancelUpload: "الغي الرفع",
    chooseTheFile: "اختار الملف",
    alreadyOnServer: (percent: string, size: string) =>
      `${percent}% من ${size} موجودين على السيرفر أصلًا. اختار نفس الملف تاني عشان تكمّل من هناك.`,
    uploadingLabel: (name: string) => `بنرفع ${name}`,
    preparingLabel: (name: string) => `بنجهّز ${name}`,

    connectionDropping: "الاتصال بيقطع كل شوية.",
    cancelled: "اتلغى.",

    failures: {
      toolsMissing: "السيرفر ده مش قادر يجهّز فيديوهات لسه — ffmpeg مش متثبّت عليه. وكل حاجة تانية شغّالة.",
      /*
       * The server writes these two itself, in English, with figures in the
       * sentence and no code to rebuild them from — so English passes its
       * words through and Arabic says the same thing without the figures.
       * The argument stays, unread, because both sides of the dictionary
       * must take the same arguments.
       */
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      tooLarge: (_serverSaid: string) => "الفيديو ده أكبر من أكبر حجم الموقع ده بياخده.",
      typeRefused: (name: string) =>
        `${name} مش نوع فيديو الموقع ده يقدر يجهّزه. استخدم MP4 أو MOV أو M4V أو WebM أو MKV.`,
      notAVideo: (name: string) => `${name} مافيهوش فيديو السيرفر يقدر يقراه. يمكن يكون تالف.`,
      checkFailed: (name: string) =>
        `السيرفر ماقدرش يفحص ${name} دلوقتي. مافيش حاجة ضاعت — الملف كله على السيرفر. جرّب تاني ` +
        "بعد كام دقيقة.",
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      notEnoughSpace: (_serverSaid: string) =>
        "مافيش مساحة كفاية على السيرفر للفيديو ده. امسح فيديو مش محتاجه، أو اطلب مساحة أكبر.",
      uploadInProgress: "الدرس ده فيه فيديو تاني بيترفع. الغي اللي بيترفع الأول.",
      uploadGone: "الرفع ده مابقاش على السيرفر. يمكن يكون انتهت مدته، أو اتلغى من تاب تاني.",
      lessonGone: "الدرس ده مابقاش موجود، فالفيديو ماتحفظش.",
      chunkTooLarge: "المتصفح بعت أكبر من اللي السيرفر بياخده في المرة الواحدة.",
      cancelled: (name: string) => `${name} اتلغى.`,
      unreachable: (name: string) => `${name} مارفعش — السيرفر مارجعش رد.`,
      generic: (name: string) => `${name} مارفعش.`,
    },

    lessThanAMinute: "فاضل أقل من دقيقة",
    minutesLeft: (n: number) =>
      count(n, {
        zero: "فاضل أقل من دقيقة",
        one: "فاضل حوالي دقيقة",
        two: "فاضل حوالي دقيقتين",
        few: "فاضل حوالي {n} دقايق",
        many: "فاضل حوالي {n} دقيقة",
        other: "فاضل حوالي {n} دقيقة",
      }),
    hoursLeft: (n: number) =>
      count(n, {
        zero: "فاضل أقل من ساعة",
        one: "فاضل حوالي ساعة",
        two: "فاضل حوالي ساعتين",
        few: "فاضل حوالي {n} ساعات",
        many: "فاضل حوالي {n} ساعة",
        other: "فاضل حوالي {n} ساعة",
      }),
  },
} satisfies AdminLessonDict;
