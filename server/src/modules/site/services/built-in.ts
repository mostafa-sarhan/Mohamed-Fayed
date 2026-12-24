/**
 * What the home page says before anybody has saved anything.
 *
 * Not placeholders: this is the real copy the site shipped with, the same
 * words the client's `home/default-content.ts` holds. Kept here so a fresh
 * database serves a complete page rather than a scaffold of empty headings —
 * the owner opens the editor and finds the site as it is, with something to
 * change rather than everything to write.
 *
 * The two copies are deliberate and the duplication is the lesser evil: the
 * client needs its text without a round trip for the first paint, and the
 * server needs it without importing from the client. There is a test that
 * reads the client's file and checks the two still agree.
 */

import { isCardProviderReady } from "../../../lib/payments/card-provider.js";
import type { Pair, SiteFilm, SiteHome, SiteLogo, SiteQuestion, SiteSettingsView } from "./site.types.js";

export const BUILT_IN_HOME: Omit<SiteHome, "films" | "logos" | "questions"> & {
  films: never[];
  logos: never[];
  questions: never[];
} = {
  heroKicker: {
    en: "Recorded course in AI visuals and AI video",
    ar: "كورس مسجل في الصور والفيديو بالذكاء الاصطناعي",
  },
  heroTitle: {
    en: "From zero to\ncreating professional\ncommercials with AI.",
    ar: "تعلم صناعة الإعلانات\nالاحترافية بالذكاء\nالاصطناعي من الصفر.",
  },
  heroSubtitle: {
    en: "An all-in-one program that takes you from zero experience to creating professional images and videos with AI. Learn the tools, develop creative concepts, build your portfolio and online presence, create content, and learn how to find and work with clients — all with a private creative community.",
    ar: "مش مجرد كورس أدوات. هتتعلم إزاي تحول أفكارك لصور وفيديوهات إعلانية، وتبني بورتفوليو وموقع لشغلك، وتصنع محتوى وتوصل للعملاء. رحلة متكاملة من أول خطوة، مع مجتمع خاص تتعلم وتتطور معاه.",
  },
  heroCtaLabel: { en: "Join the course", ar: "انضم للكورس" },
  mentorName: { en: "Mohamed\nFayed", ar: "محمد\nفايد" },
  mentorRole: { en: "", ar: "" },
  mentorBio: {
    en: "I’m a creative director and AI visual producer specializing in commercial images, product campaigns and video production. I created this program to share the practical workflows behind my client projects and help you develop both the creative skills and business knowledge needed to start working with brands. We’ll explore real commercial projects created for actual clients.",
    ar: "أنا محمد فايد، مخرج إبداعي متخصص في إنتاج الصور والفيديوهات الإعلانية بالذكاء الاصطناعي. عملت البرنامج ده عشان أشارك معاك طريقة شغلي في المشاريع الحقيقية، وأساعدك تبني مهاراتك وتتعلم إزاي تقدم خدمات احترافية للبراندات. هنشتغل على مشاريع مبنية على شغل حقيقي لعملاء حقيقيين.",
  },
  footerDescription: {
    en: "Learn to make commercials with AI, from your first idea to your first paying client.",
    ar: "اتعلم صناعة الإعلانات بالذكاء الاصطناعي، من أول فكرة لحد أول عميل.",
  },
  galleryLead: {
    en: "Every lesson ends in something real: a product shot, a campaign visual or a finished commercial you can offer to a client.",
    ar: "هتتعلم بالتطبيق على شغل حقيقي، من صور المنتجات والحملات لحد إعلان متكامل تقدر تقدمه لعميل.",
  },
  audiences: [
    {
      heading: { en: "Beginners", ar: "المبتدئين" },
      body: {
        en: "Never used AI tools before? Start with the fundamentals and build your skills step by step, from your first image to a complete commercial.",
        ar: "لو عمرك ما استخدمت أدوات الذكاء الاصطناعي، هنبدأ معاك من الأساسيات ونطور مهاراتك خطوة بخطوة، من أول صورة لحد تنفيذ إعلان كامل.",
      },
    },
    {
      heading: { en: "Designers", ar: "المصممين" },
      body: {
        en: "You already have a creative eye. Learn to bring your ideas to life with AI images and videos, expand your services, and create commercial work for clients.",
        ar: "لو عندك خبرة في التصميم وعين إبداعية، هتتعلم توظف الذكاء الاصطناعي في شغلك وتوسع خدماتك وتنتج صور وفيديوهات إعلانية احترافية للعملاء.",
      },
    },
  ],
  numbers: [
    {
      value: 150,
      suffix: "+",
      label: { en: "Brands worked with worldwide", ar: "براند اشتغلت معاهم حول العالم" },
    },
    {
      value: 320,
      suffix: "+",
      label: { en: "Projects delivered", ar: "مشروع تم تنفيذه" },
    },
  ],
  trailerSrc: null,
  trailerAssetId: null,
  trailerPosterSrc: null,
  trailerPosterAssetId: null,
  mentorPhotoSrc: null,
  films: [],
  logos: [],
  questions: [],
};

/** What the settings are before the owner has filled any of them in. */
export const BUILT_IN_SETTINGS: SiteSettingsView = {
  whatsappNumber: null,
  supportEmail: null,
  instapayHandle: null,
  replyTime: null,
  isRegistrationOpen: true,
  // Both on, because a site with neither has join buttons that lead nowhere.
  isCardPaymentOn: true,
  // Derived, never stored. `readSite` recomputes it; the value here is only
  // what a database with no settings row at all would answer, and it has to
  // agree with the provider rather than with the wish above.
  cardPaymentAvailable: isCardProviderReady(),
  isInstapayOn: true,
  // No address until the owner gives one. Empty draws nothing, rather than
  // inventing a place the business is not.
  address: { en: "", ar: "" },
  socials: [],
};

/** The questions a new installation starts with, in the page's order. */
export const BUILT_IN_QUESTIONS: { question: Pair; answer: Pair }[] = [
  {
    question: { en: "Do I need any previous experience?", ar: "هل محتاج خبرة سابقة؟" },
    answer: {
      en: "No. The program starts from zero, with no previous AI or production experience required.",
      ar: "لأ، هنبدأ معاك من الصفر ومش محتاج خبرة في الذكاء الاصطناعي أو الإنتاج.",
    },
  },
  {
    question: { en: "Are the sessions live?", ar: "هل المحاضرات لايف؟" },
    answer: {
      en: "No. All lessons are recorded, so you can learn at your own pace.",
      ar: "كل الدروس مسجلة وتقدر تتعلم في الوقت اللي يناسبك.",
    },
  },
  {
    question: { en: "Which tools does the program use?", ar: "هنستخدم أدوات إيه؟" },
    answer: {
      en: "You will learn how to choose between Claude and ChatGPT, and between Magnific and Higgsfield, depending on your needs. The tools and subscription options are introduced in the AI Tools chapter.",
      ar: "هتتعلم تختار بين Claude وChatGPT، وبين Magnific وHiggsfield حسب احتياجاتك. هنشرح الأدوات والاشتراكات في شابتر AI Tools.",
    },
  },
  {
    question: { en: "How long do I keep access?", ar: "هفضل محتفظ بالبرنامج لمدة قد إيه؟" },
    answer: {
      en: "You get lifetime access to the program.",
      ar: "هيكون عندك وصول للبرنامج مدى الحياة.",
    },
  },
  {
    question: { en: "Is there a community?", ar: "هل فيه مجتمع خاص؟" },
    answer: {
      en: "Yes. You get access to a private creative community and lifetime feedback on WhatsApp.",
      ar: "أيوه، هتنضم لمجتمع إبداعي خاص، ومعاك فيدباك مدى الحياة على واتساب.",
    },
  },
  {
    question: { en: "How do I pay?", ar: "إزاي أدفع؟" },
    answer: {
      en: "You can pay through the course platform or via InstaPay by contacting us on WhatsApp.",
      ar: "تقدر تدفع من خلال منصة البرنامج أو بإنستاباي عن طريق التواصل معانا على واتساب.",
    },
  },
];

/*
 * The films, marks and questions a page nobody has edited is showing.
 *
 * Handed out as rows, so the editor opens on exactly what a visitor sees and
 * each one can be renamed, hidden, moved or replaced from the first visit.
 * The files sit beside the page, under /home/, with their key for a name.
 */

const FILMS: [key: string, en: string, ar: string, isInScene: boolean][] = [
  ["work-1", "Perfume ad", "إعلان عطر", true],
  ["work-2", "Watch ad", "إعلان ساعة", true],
  ["work-3", "Jewellery ad", "إعلان مجوهرات", false],
  ["work-4", "Perfume ad", "إعلان عطر", false],
  ["work-5", "Eyewear ad", "إعلان نضارة", false],
  ["work-6", "Perfume ad", "إعلان عطر", true],
  ["work-7", "Watch ad", "إعلان ساعة", false],
];

const LOGOS: [key: string, name: string][] = [
  ["logo-1", "General Entertainment Authority"],
  ["logo-2", "Assaf"],
  ["logo-3", "AMD Perfumes"],
  ["logo-4", "Alsultan Coffee"],
  ["logo-5", "Dar Al-Ritaj"],
  ["logo-6", "Inhale"],
  ["logo-7", "Dr. Elnazer"],
  ["logo-8", "Izel"],
];

/** The only names a row may give for a file the site ships with. */
export const BUILT_IN_FILM_KEYS: ReadonlySet<string> = new Set(FILMS.map(([key]) => key));
export const BUILT_IN_LOGO_KEYS: ReadonlySet<string> = new Set(LOGOS.map(([key]) => key));

export const builtInFilmSrc = (key: string): string => `/home/${key}.mp4`;
export const builtInFilmPoster = (key: string): string => `/home/${key}.jpg`;
export const builtInLogoSrc = (key: string): string => `/home/${key}.png`;

export const STARTING_FILMS: SiteFilm[] = FILMS.map(([key, en, ar, isInScene]) => ({
  id: key,
  builtIn: key,
  assetId: null,
  caption: { en, ar },
  isVisible: true,
  isInScene,
  src: builtInFilmSrc(key),
  posterSrc: builtInFilmPoster(key),
}));

export const STARTING_LOGOS: SiteLogo[] = LOGOS.map(([key, name]) => ({
  id: key,
  builtIn: key,
  assetId: null,
  name: { en: name, ar: name },
  isVisible: true,
  src: builtInLogoSrc(key),
}));

/** `question-1`: a name no saved row can have, so the editor sends it as new. */
export const STARTING_QUESTIONS: SiteQuestion[] = BUILT_IN_QUESTIONS.map((row, at) => ({
  id: `question-${String(at + 1)}`,
  question: row.question,
  answer: row.answer,
  isVisible: true,
}));
