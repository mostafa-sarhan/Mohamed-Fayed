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

import type { SiteHome, SiteSettingsView } from "./site.types.js";

export const BUILT_IN_HOME: Omit<SiteHome, "films" | "logos" | "questions"> & {
  films: never[];
  logos: never[];
  questions: never[];
} = {
  heroKicker: {
    en: "Recorded course in AI visuals and AI video",
    ar: "كورس مسجّل في الصور والفيديو بالذكاء الاصطناعي",
  },
  heroTitle: {
    en: "From zero to creating professional commercials with AI.",
    ar: "من الصفر لعمل إعلانات احترافية بالذكاء الاصطناعي.",
  },
  heroSubtitle: {
    en: "The course on making commercials with AI.",
    ar: "الكورس اللي بيعلّمك تعمل إعلانات بالذكاء الاصطناعي.",
  },
  heroCtaLabel: { en: "Join the course", ar: "اشترك في الكورس" },
  mentorName: { en: "Mohamed Fayed", ar: "محمد فايد" },
  mentorRole: { en: "Commercial director", ar: "مخرج إعلانات" },
  mentorBio: { en: "", ar: "" },
  footerDescription: {
    en: "Learn to make product commercials with AI, from your first prompt to your first paying client.",
    ar: "اتعلّم تعمل إعلانات منتجات بالذكاء الاصطناعي، من أول برومبت لأول عميل.",
  },
  trailerSrc: null,
  trailerPosterSrc: null,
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
  isInstapayOn: true,
  socials: [],
};
