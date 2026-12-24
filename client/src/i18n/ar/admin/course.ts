import type { AdminCourseDict } from "../../types";
import { counterFor } from "../../plural";

/** See ../../en/admin/course.ts — English is the source of truth. */
const count = counterFor("ar");

export const course = {
  title: "الكورس",
  loading: "بنحمّل…",
  summary: (title: string, modules: string, lessons: string, free: string) =>
    `${title} · ${modules} · ${lessons} · ${free} مجاني`,
  modules: (n: number) =>
    count(n, {
      zero: "مافيش وحدات",
      one: "وحدة واحدة",
      two: "وحدتين",
      few: "{n} وحدات",
      many: "{n} وحدة",
      other: "{n} وحدة",
    }),
  lessons: (n: number) =>
    count(n, {
      zero: "مافيش دروس",
      one: "درس واحد",
      two: "درسين",
      few: "{n} دروس",
      many: "{n} درس",
      other: "{n} درس",
    }),

  noCourse:
    "مافيش كورس على الموقع ده لحد دلوقتي. الكورس بيتعمل أول ما الموقع يتظبط، فلو انت شايف الكلام " +
    "ده يبقى قاعدة البيانات اتصفّرت — شغّل الـseed تاني وهيرجع.",

  published: "ظاهر",
  publishedOn: "الطلاب شايفين الكورس.",
  publishedOff: "الكورس مرفوع من على الموقع ومحدش جديد يقدر يشتريه.",
  isPublished: "الكورس بقى ظاهر.",
  isUnpublished: "الكورس بقى مخفي.",

  addModule: "ضيف وحدة",
  addLesson: "ضيف درس",
  dismiss: "إخفاء",

  emptyTitle: "ابدأ بأول وحدة",
  emptyBody: "الوحدة مجموعة دروس — «الأساسيات»، «الصور بالذكاء الاصطناعي». والدروس بتبقى جواها.",

  module: {
    label: (number: string, title: string) => `الوحدة ${number}: ${title}`,
    more: (title: string) => `خيارات تانية لـ${title}`,
    rename: "غيّر الاسم",
    delete: "امسح الوحدة",
    noLessons: "مافيش دروس لحد دلوقتي.",
  },

  lesson: {
    freePreview: "درس مجاني",
    freePreviewFor: (title: string) => `درس مجاني لـ${title}`,
    previewOn: "الدرس بقى مجاني.",
    previewOff: "الدرس مابقاش مجاني.",
    edit: "عدّل",
    editLesson: (title: string) => `عدّل ${title}`,
    hidden: "مخفي",
    file: "ملف",
    files: "ملفات",
  },

  move: {
    up: (label: string) => `حرّك ${label} لفوق`,
    down: (label: string) => `حرّك ${label} لتحت`,
  },

  spot: {
    lesson: (title: string, place: string) => `${title}، دلوقتي ${place}.`,
    lessonIn: (title: string, place: string, module: string) =>
      `${title}، دلوقتي ${place} في ${module}.`,
    module: (title: string, place: string) => `${title}، دلوقتي ${place}.`,
    place: (at: string, total: string) => `${at} من ${total}`,
    aLesson: "درس",
    aModule: "وحدة",
  },

  video: {
    ready: "جاهز",
    processing: "بيتجهز",
    uploading: "بيترفع",
    failed: "الفيديو فشل",
    none: "من غير فيديو",
    withPercent: (label: string, percent: string) => `${label} ${percent}%`,
  },

  notSaved: "ماتحفظش.",
  notSavedSilent: "ماتحفظش — السيرفر مارجعش رد.",
  courseAsItWas: "الكورس زي ما كان.",
  orderNotSaved: "الترتيب الجديد ماتحفظش. رجّعناه زي ما كان.",
  orderNotSavedOffline: "الترتيب الجديد ماتحفظش — السيرفر مارجعش رد. رجّعناه زي ما كان.",
  switchAsItWas: "المفتاح زي ما كان.",
  changedElsewhere: "الكورس اتغيّر في مكان تاني، فالترتيب الجديد ماتحفظش. وده الترتيب زي ما هو دلوقتي.",
  moduleNotEmpty: "الوحدة دي لسه فيها دروس. انقلهم أو امسحهم الأول.",
  didntWork: "ماشتغلش.",

  dialogs: {
    addModule: "ضيف وحدة",
    renameModule: "غيّر اسم الوحدة",
    moduleTitle: "اسم الوحدة",
    moduleTitlePlaceholder: "الأساسيات",
    moduleAdded: (title: string) => `${title} اتضافت.`,
    moduleRenamed: "اسم الوحدة اتغيّر.",
    moduleDeleted: "الوحدة اتمسحت.",

    addLesson: "ضيف درس",
    adding: "بنضيفه…",
    lessonTitle: "اسم الدرس",
    lessonTitlePlaceholder: "أول برومبت ليك",
    lessonHint: (module: string) => `هيتحط في آخر ${module}، ومخفي عن الطلاب لحد ما تنشره.`,
    lessonAdded: (title: string) => `${title} اتضاف.`,

    deleteModuleTitle: "تمسح الوحدة دي؟",
    moveLessonsFirst: "انقل دروسها الأول",
    deleting: "بنمسح…",
    stillHas: (lessons: string) => `لسه فيها ${lessons}. انقلهم لوحدة تانية أو امسحهم، وبعدين امسح دي.`,
    moduleEmpty: "فاضية، فمافيش حاجة من الكورس هتروح معاها. والخطوة دي ماينفعش ترجع فيها.",

    deleteLessonTitle: "تمسح الدرس ده؟",
    deleteLesson: "امسح الدرس",
    lessonGoes: "هيروح، والفيديو بتاعه كمان",
    andItsFiles: (files: string) => ` و${files}`,
    cannotBeUndone: ". والخطوة دي ماينفعش ترجع فيها.",
    watchedWarning: (students: string) => `${students} جزء من الدرس ده. وتقدمهم فيه هيروح كمان.`,
    studentsWatched: (n: number) =>
      count(n, {
        zero: "مافيش طلاب شافوا",
        one: "طالب واحد شاف",
        two: "طالبين شافوا",
        few: "{n} طلاب شافوا",
        many: "{n} طالب شاف",
        other: "{n} طالب شاف",
      }),
    files: (n: number) =>
      count(n, {
        zero: "مافيش ملفات",
        one: "ملف واحد",
        two: "ملفين",
        few: "{n} ملفات",
        many: "{n} ملف",
        other: "{n} ملف",
      }),

    unpublishTitle: "ترفع الكورس من على الموقع؟",
    unpublish: "ارفعه من الموقع",
    unpublishBody: "الزوار الجداد مش هيشوفوا الكورس ومحدش جديد يقدر يشتريه.",
    unpublishBody2:
      "الطلاب اللي مشتركين بالفعل هيفضل معاهم كل حاجة — كل درس كانوا بيشوفوه، لسه هيشوفوه. " +
      "ولما تنشره تاني هيرجع على الموقع.",

    removeVideoTitle: "تشيل الفيديو ده؟",
    removeVideo: "شيل الفيديو",
    removing: "بنشيله…",
    removeVideoBody:
      "الطلاب مش هيشوفوا الدرس ده تاني: الدرس محتاج فيديو جاهز للمشاهدة عشان أي حد يشوفه، " +
      "ظاهر أو مخفي.",
    removeVideoBody2:
      "الفيديو المجهّز بيتمسح من السيرفر وماينفعش يرجع. ولو رفعته تاني هيتجهّز من الأول.",
  },
} satisfies AdminCourseDict;
