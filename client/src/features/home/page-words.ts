import type { Lang } from "../../i18n/lang";
import type { HomeWords } from "./content.types";

/**
 * The words on the home page that are not the owner's to edit: the facts, the
 * price copy, the headings of the sections and what its buttons say.
 *
 * Everything he can change in the dashboard is **not** here, and must not
 * come back. It lives in one place, the database, and reaches the page
 * through `GET /api/site`. A second copy in this file used to be drawn for a
 * moment on every load, so a film he had replaced months ago flashed up
 * before his own.
 */

/* -- English --------------------------------------------------------------- */

const en: HomeWords = {
  hero: {
    instapay: "Pay with InstaPay on WhatsApp",
  },

  trailer: {
    play: "Watch the trailer",
    sound: "Watch with sound",
    alt: "Mohamed Fayed introducing the course.",
  },

  facts: [
    { id: "format", term: "Format", detail: "Recorded video lessons" },
    { id: "level", term: "Level", detail: "No AI experience needed" },
    {
      id: "covers",
      term: "Covers",
      detail:
        "Creative direction, AI image production, AI video production, portfolio building & client acquisition",
    },
    { id: "goal", term: "Goal", detail: "Output you can sell from day one" },
  ],

  scene: {
    headingLines: ["See the level of work", "you will learn to make."],
  },

  gallery: {
    label: "Gallery",
    previous: "Previous",
    next: "Next",
    playPause: "Play or pause",
    film: (n) => `Video ${n}`,
  },

  audiences: {
    heading: "Who is this course for?",
  },

  curriculum: {
    headingLines: ["What you", "will learn."],
  },

  mentor: {
    photoAlt: "Mohamed Fayed",
    logosLabel: "Selected clients",
  },

  price: {
    heading: "Take the first step.",
    lead: (seats) => `Exclusive launch price for the first ${seats} students only.`,
    instead: (oldPrice) => `instead of ${oldPrice}`,
    how: "Pay by card on the course platform, or with InstaPay by sending us a message on WhatsApp.",
    join: "Join the course",
    instapay: "Pay with InstaPay on WhatsApp",
    includes: [
      "All recorded modules",
      "Breakdowns of real projects",
      "Lifetime access",
      "Lifetime feedback on WhatsApp",
      "Private creative community",
    ],
  },

  faq: {
    heading: "Before you enrol.",
    contact: "Contact us",
  },

  meta: {
    title: "Mohamed Fayed — Learn to make commercials with AI",
    description:
      "An all-in-one program that takes you from zero experience to creating professional images and videos with AI, and to your first paying client.",
  },
};

/* -- Arabic ---------------------------------------------------------------- */

const ar: HomeWords = {
  hero: {
    instapay: "ادفع بإنستاباي عبر واتساب",
  },

  trailer: {
    play: "شوف الفيديو التعريفي",
    sound: "شغّل الصوت",
    alt: "محمد فايد بيقدّم الكورس.",
  },

  facts: [
    { id: "format", term: "نظام الدراسة", detail: "دروس فيديو مسجلة" },
    { id: "level", term: "المستوى", detail: "مش محتاج خبرة سابقة" },
    {
      id: "covers",
      term: "المحتوى",
      detail: "التوجيه الإبداعي، إنتاج الصور والفيديوهات، بناء البورتفوليو والوصول للعملاء",
    },
    { id: "goal", term: "الهدف", detail: "شغل تقدر تقدمه للعملاء من أول يوم" },
  ],

  scene: {
    headingLines: ["شوف مستوى الشغل", "اللي هتتعلم تنفذه."],
  },

  gallery: {
    label: "معرض الأعمال",
    previous: "اللي قبله",
    next: "اللي بعده",
    playPause: "تشغيل أو إيقاف",
    film: (n) => `فيديو ${n}`,
  },

  audiences: {
    heading: "الكورس ده لمين؟",
  },

  curriculum: {
    headingLines: ["هتتعلم إيه", "في الكورس."],
  },

  mentor: {
    photoAlt: "محمد فايد",
    logosLabel: "بعض العملاء",
  },

  price: {
    heading: "ابدأ النهارده.",
    lead: (seats) => `سعر الإطلاق لأول ${seats} مشترك فقط.`,
    instead: (oldPrice) => `بدل ${oldPrice}`,
    how: "تقدر تدفع بالكارت من خلال منصة البرنامج أو عن طريق إنستاباي بالتواصل معانا على واتساب.",
    join: "انضم للكورس",
    instapay: "ادفع بإنستاباي عبر واتساب",
    includes: [
      "كل الدروس المسجلة",
      "شرح مشاريع حقيقية",
      "وصول مدى الحياة",
      "فيدباك مدى الحياة على واتساب",
      "مجتمع إبداعي خاص",
    ],
  },

  faq: {
    heading: "أسئلة قبل ما تسجل.",
    contact: "تواصل معانا",
  },

  meta: {
    title: "محمد فايد — تعلم صناعة الإعلانات بالذكاء الاصطناعي",
    description:
      "برنامج متكامل يأخذك من الصفر إلى إنتاج صور وفيديوهات إعلانية احترافية بالذكاء الاصطناعي، ولحد أول عميل.",
  },
};

const WORDS: Record<Lang, HomeWords> = { ar, en };

export function pageWords(lang: Lang): HomeWords {
  return WORDS[lang];
}
