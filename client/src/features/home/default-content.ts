import type { Lang } from "../../i18n/lang";
import type { ClientLogo, HomeContent, Work } from "./content.types";

/**
 * What the home page says before anyone has edited it.
 *
 * Content, not interface wording, which is why it is here and not in
 * `src/i18n`: the dictionaries hold the words the *software* says — buttons,
 * errors, labels — and those are ours to write. These are the course's own
 * words, the owner's to change, and the stage after next lets them change
 * them from the dashboard. At that point this file becomes the fallback for
 * an installation where nothing has been saved yet, and `GET /api/site`
 * returns the same shape.
 *
 * **Only the page itself imports this.** Every section takes its content as
 * props, so none of them knows whether the words came from here or from the
 * server — which is the whole point, and is what will make swapping the
 * source a one-line change in `HomePage`.
 */

/* -- the films -------------------------------------------------------------
 *
 * Plain names, in order, with the caption carrying what the film shows. The
 * design's own file names were the brands'; a file name is forever and a
 * caption is not, so the brand lives in the caption where it can be changed.
 */

const WORK_STARTS = [5.05, 3.05, 6.06, 1.45, 2.45, 2.56, 1.45];

function works(captions: string[], indexWord: (n: string) => string): Work[] {
  return captions.map((caption, i) => ({
    id: `work-${String(i + 1)}`,
    src: `/home/work-${String(i + 1)}.mp4`,
    poster: `/home/work-${String(i + 1)}.jpg`,
    caption,
    index: indexWord(String(i + 1)),
    startAt: WORK_STARTS[i] ?? 0,
  }));
}

/** The client marks. The alt text is an organisation's name, and must be. */
const LOGOS: ClientLogo[] = [
  { id: "logo-1", src: "/home/logo-1.png", alt: "General Entertainment Authority", width: 114, height: 75 },
  { id: "logo-2", src: "/home/logo-2.png", alt: "Assaf", width: 230, height: 36 },
  { id: "logo-3", src: "/home/logo-3.png", alt: "AMD Perfumes", width: 142, height: 61 },
  { id: "logo-4", src: "/home/logo-4.png", alt: "Alsultan Coffee", width: 230, height: 17 },
  { id: "logo-5", src: "/home/logo-5.png", alt: "Dar Al-Ritaj", width: 142, height: 61 },
  { id: "logo-6", src: "/home/logo-6.png", alt: "Inhale", width: 160, height: 54 },
  { id: "logo-7", src: "/home/logo-7.png", alt: "Dr. Elnazer", width: 138, height: 63 },
  { id: "logo-8", src: "/home/logo-8.png", alt: "Izel", width: 168, height: 51 },
];

/* -- English --------------------------------------------------------------- */

const en: HomeContent = {
  hero: {
    headingLines: ["From zero to", "creating professional", "commercials with AI."],
    body: "An all-in-one program that takes you from zero experience to creating professional images and videos with AI. Learn the tools, develop creative concepts, build your portfolio and online presence, create content, and learn how to find and work with clients — all with a private creative community.",
    join: "Join the course",
    instapay: "Pay with InstaPay on WhatsApp",
  },

  trailer: {
    poster: "/home/trailer.jpg",
    // No trailer yet. The play button is not drawn until there is one.
    src: null,
    play: "Watch the trailer",
    alt: "A perfume bottle lit on a table at sunset.",
    pending: "The trailer goes here once it is filmed",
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
    workIds: ["work-1", "work-6", "work-2"],
  },

  gallery: {
    lead: "Every lesson ends in something real: a product shot, a campaign visual or a finished commercial you can offer to a client.",
    label: "Gallery",
    previous: "Previous",
    next: "Next",
    playPause: "Play or pause",
  },

  works: works(
    ["Perfume ad", "Watch ad", "Jewellery ad", "Perfume ad", "Eyewear ad", "Perfume ad", "Watch ad"],
    (n) => `Video ${n}`,
  ),

  audiences: {
    heading: "Who it is for",
    items: [
      {
        id: "beginners",
        heading: "Beginners",
        body: "Never used AI tools before? Start with the fundamentals and build your skills step by step, from your first image to a complete commercial.",
      },
      {
        id: "designers",
        heading: "Designers",
        body: "You already have a creative eye. Learn to bring your ideas to life with AI images and videos, expand your services, and create commercial work for clients.",
      },
    ],
  },

  curriculum: {
    headingLines: ["What you", "will learn."],
    outcomeLabel: "What you leave with",
  },

  mentor: {
    nameLines: ["Mohamed", "Fayed"],
    photo: "/home/mentor.jpg",
    photoAlt: "Mohamed Fayed",
    body: "I’m a creative director and AI visual producer specializing in commercial images, product campaigns and video production. I created this program to share the practical workflows behind my client projects and help you develop both the creative skills and business knowledge needed to start working with brands. We’ll explore real commercial projects created for actual clients.",
    numbers: [
      { id: "brands", value: 150, suffix: "+", label: "Brands worked with worldwide" },
      { id: "projects", value: 320, suffix: "+", label: "Projects delivered" },
    ],
    logosLabel: "Selected clients",
  },

  logos: LOGOS,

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
    items: [
      {
        id: "experience",
        question: "Do I need any previous experience?",
        answer:
          "No. The program starts from zero, with no previous AI or production experience required.",
      },
      {
        id: "live",
        question: "Are the sessions live?",
        answer: "No. All lessons are recorded, so you can learn at your own pace.",
      },
      {
        id: "tools",
        question: "Which tools does the program use?",
        answer:
          "You will learn how to choose between Claude and ChatGPT, and between Magnific and Higgsfield, depending on your needs. The tools and subscription options are introduced in the AI Tools chapter.",
      },
      {
        id: "access",
        question: "How long do I keep access?",
        answer: "You get lifetime access to the program.",
      },
      {
        id: "community",
        question: "Is there a community?",
        answer:
          "Yes. You get access to a private creative community and lifetime feedback on WhatsApp.",
      },
      {
        id: "pay",
        question: "How do I pay?",
        answer:
          "You can pay through the course platform or via InstaPay by contacting us on WhatsApp.",
      },
    ],
  },

  meta: {
    title: "Mohamed Fayed — Learn to make commercials with AI",
    description:
      "An all-in-one program that takes you from zero experience to creating professional images and videos with AI, and to your first paying client.",
  },
};

/* -- Arabic ---------------------------------------------------------------- */

const ar: HomeContent = {
  hero: {
    headingLines: ["تعلم صناعة الإعلانات", "الاحترافية بالذكاء", "الاصطناعي من الصفر."],
    body: "مش مجرد كورس أدوات. هتتعلم إزاي تحول أفكارك لصور وفيديوهات إعلانية، وتبني بورتفوليو وموقع لشغلك، وتصنع محتوى وتوصل للعملاء. رحلة متكاملة من أول خطوة، مع مجتمع خاص تتعلم وتتطور معاه.",
    join: "انضم للكورس",
    instapay: "ادفع بإنستاباي عبر واتساب",
  },

  trailer: {
    poster: "/home/trailer.jpg",
    src: null,
    play: "شوف الفيديو التعريفي",
    alt: "زجاجة عطر على ترابيزة في ضوء الغروب.",
    pending: "الفيديو التعريفي هيتحط هنا بعد تصويره",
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
    workIds: ["work-1", "work-6", "work-2"],
  },

  gallery: {
    lead: "هتتعلم بالتطبيق على شغل حقيقي، من صور المنتجات والحملات لحد إعلان متكامل تقدر تقدمه لعميل.",
    label: "معرض الأعمال",
    previous: "اللي قبله",
    next: "اللي بعده",
    playPause: "تشغيل أو إيقاف",
  },

  works: works(
    ["إعلان عطر", "إعلان ساعة", "إعلان مجوهرات", "إعلان عطر", "إعلان نضارة", "إعلان عطر", "إعلان ساعة"],
    (n) => `فيديو ${n}`,
  ),

  audiences: {
    heading: "الكورس ده لمين",
    items: [
      {
        id: "beginners",
        heading: "المبتدئين",
        body: "لو عمرك ما استخدمت أدوات الذكاء الاصطناعي، هنبدأ معاك من الأساسيات ونطور مهاراتك خطوة بخطوة، من أول صورة لحد تنفيذ إعلان كامل.",
      },
      {
        id: "designers",
        heading: "المصممين",
        body: "لو عندك خبرة في التصميم وعين إبداعية، هتتعلم توظف الذكاء الاصطناعي في شغلك وتوسع خدماتك وتنتج صور وفيديوهات إعلانية احترافية للعملاء.",
      },
    ],
  },

  curriculum: {
    headingLines: ["هتتعلم إيه", "في الكورس."],
    outcomeLabel: "هتخرج بإيه؟",
  },

  mentor: {
    nameLines: ["محمد", "فايد"],
    photo: "/home/mentor.jpg",
    photoAlt: "محمد فايد",
    body: "أنا محمد فايد، مخرج إبداعي متخصص في إنتاج الصور والفيديوهات الإعلانية بالذكاء الاصطناعي. عملت البرنامج ده عشان أشارك معاك طريقة شغلي في المشاريع الحقيقية، وأساعدك تبني مهاراتك وتتعلم إزاي تقدم خدمات احترافية للبراندات. هنشتغل على مشاريع مبنية على شغل حقيقي لعملاء حقيقيين.",
    numbers: [
      { id: "brands", value: 150, suffix: "+", label: "براند اشتغلت معاهم حول العالم" },
      { id: "projects", value: 320, suffix: "+", label: "مشروع تم تنفيذه" },
    ],
    logosLabel: "بعض العملاء",
  },

  logos: LOGOS,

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
    items: [
      {
        id: "experience",
        question: "هل محتاج خبرة سابقة؟",
        answer: "لأ، هنبدأ معاك من الصفر ومش محتاج خبرة في الذكاء الاصطناعي أو الإنتاج.",
      },
      {
        id: "live",
        question: "هل المحاضرات لايف؟",
        answer: "كل الدروس مسجلة وتقدر تتعلم في الوقت اللي يناسبك.",
      },
      {
        id: "tools",
        question: "هنستخدم أدوات إيه؟",
        answer:
          "هتتعلم تختار بين Claude وChatGPT، وبين Magnific وHiggsfield حسب احتياجاتك. هنشرح الأدوات والاشتراكات في شابتر AI Tools.",
      },
      {
        id: "access",
        question: "هفضل محتفظ بالبرنامج لمدة قد إيه؟",
        answer: "هيكون عندك وصول للبرنامج مدى الحياة.",
      },
      {
        id: "community",
        question: "هل فيه مجتمع خاص؟",
        answer: "أيوه، هتنضم لمجتمع إبداعي خاص، ومعاك فيدباك مدى الحياة على واتساب.",
      },
      {
        id: "pay",
        question: "إزاي أدفع؟",
        answer: "تقدر تدفع من خلال منصة البرنامج أو بإنستاباي عن طريق التواصل معانا على واتساب.",
      },
    ],
  },

  meta: {
    title: "محمد فايد — تعلم صناعة الإعلانات بالذكاء الاصطناعي",
    description:
      "برنامج متكامل يأخذك من الصفر إلى إنتاج صور وفيديوهات إعلانية احترافية بالذكاء الاصطناعي، ولحد أول عميل.",
  },
};

const CONTENT: Record<Lang, HomeContent> = { ar, en };

export function homeContent(lang: Lang): HomeContent {
  return CONTENT[lang];
}
