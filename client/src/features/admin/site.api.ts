import { adminRequest } from "./admin.api";
import type { SavedHome, SavedSettings, SavedSite } from "../home/site.api";
import type { Dictionary } from "../../i18n/types";

/** The wording, in whichever language the page is being read in. */
type MissingWords = Dictionary["admin"]["home"]["missing"];

/**
 * The owner's side of the home page and the settings.
 *
 * The same shape the public route answers with, which is what lets the
 * editor's preview be the real page rather than a drawing of it: what is
 * posted into the frame is exactly what will be saved.
 */

export type { SavedHome, SavedSettings, SavedSite };

export function getSiteForEditing(): Promise<SavedSite> {
  return adminRequest<SavedSite>("/site");
}

export type HomeSave = {
  savedAt: string | null;
  home: {
    heroKicker: { en: string; ar: string };
    heroTitle: { en: string; ar: string };
    heroSubtitle: { en: string; ar: string };
    heroCtaLabel: { en: string; ar: string };
    mentorName: { en: string; ar: string };
    mentorRole: { en: string; ar: string };
    mentorBio: { en: string; ar: string };
    footerDescription: { en: string; ar: string };
    trailerAssetId: string | null;
    trailerPosterAssetId: string | null;
    mentorPhotoAssetId: string | null;
    films: { id: string; caption: { en: string; ar: string }; isVisible: boolean; isInScene: boolean }[];
    logos: { id: string; name: { en: string; ar: string }; isVisible: boolean }[];
    questions: {
      id: string;
      question: { en: string; ar: string };
      answer: { en: string; ar: string };
      isVisible: boolean;
    }[];
  };
};

export function putHome(save: HomeSave): Promise<SavedSite> {
  return adminRequest<SavedSite>("/site/home", { method: "PUT", body: save });
}

export type SettingsSave = {
  whatsappNumber: string | null;
  supportEmail: string | null;
  instapayHandle: string | null;
  replyTime: "FEW_HOURS" | "WITHIN_24_HOURS" | null;
  isRegistrationOpen: boolean;
  isCardPaymentOn: boolean;
  isInstapayOn: boolean;
  socials: { platform: string; url: string }[];
};

export function putSettings(settings: SettingsSave): Promise<SavedSettings> {
  return adminRequest<SavedSettings>("/site/settings", { method: "PUT", body: settings });
}

/** How many films the dark scene lights up. The design's three. */
export const SCENE_FILMS = 3;

/**
 * What stops this page being saved, in the owner's words.
 *
 * The same rules the server applies, checked here so the owner is told before
 * the round trip rather than after it. The server's answer is still the one
 * that decides — this only has to agree with it, and there is a test that
 * both lists come out the same for the same page.
 */
export function whatIsMissing(
  home: HomeSave["home"],
  words: MissingWords,
  locale: string,
): string[] {
  const problems: string[] = [];

  const required: [keyof HomeSave["home"], string][] = [
    ["heroKicker", words.kicker],
    ["heroTitle", words.headline],
    ["heroCtaLabel", words.joinButton],
    ["mentorName", words.mentorName],
    ["footerDescription", words.footerDescription],
  ];

  for (const [field, what] of required) {
    const value = home[field] as { en: string; ar: string };
    const enEmpty = value.en.trim() === "";
    const arEmpty = value.ar.trim() === "";

    if (enEmpty && arEmpty) problems.push(words.emptyBoth(what));
    else if (enEmpty) problems.push(words.emptyEnglish(what));
    else if (arEmpty) problems.push(words.emptyArabic(what));
  }

  if (home.films.some((f) => f.caption.en.trim() === "" || f.caption.ar.trim() === "")) {
    problems.push(words.filmCaption);
  }

  if (
    home.questions.some(
      (q) =>
        q.question.en.trim() === "" ||
        q.question.ar.trim() === "" ||
        q.answer.en.trim() === "" ||
        q.answer.ar.trim() === "",
    )
  ) {
    problems.push(words.questionWording);
  }

  const inScene = home.films.filter((f) => f.isInScene).length;
  if (inScene !== SCENE_FILMS) {
    const numbers = new Intl.NumberFormat(locale);
    problems.push(words.sceneCount(numbers.format(SCENE_FILMS), numbers.format(inScene)));
  }

  return problems;
}

/** The saved shape, turned into what a save sends. */
export function toSave(site: SavedSite): HomeSave {
  const home = site.home;

  return {
    savedAt: site.savedAt,
    home: {
      heroKicker: home.heroKicker,
      heroTitle: home.heroTitle,
      heroSubtitle: home.heroSubtitle,
      heroCtaLabel: home.heroCtaLabel,
      mentorName: home.mentorName,
      mentorRole: home.mentorRole,
      mentorBio: home.mentorBio,
      footerDescription: home.footerDescription,
      // Read back out of the public URL the server handed over: the editor
      // never sees a storage key, and does not need one.
      trailerAssetId: assetIdOf(home.trailerSrc),
      trailerPosterAssetId: assetIdOf(home.trailerPosterSrc),
      mentorPhotoAssetId: assetIdOf(home.mentorPhotoSrc),
      films: home.films.map((film) => ({
        id: film.id,
        caption: film.caption,
        isVisible: film.isVisible,
        isInScene: film.isInScene,
      })),
      logos: home.logos.map((logo) => ({
        id: logo.id,
        name: logo.name,
        isVisible: logo.isVisible,
      })),
      questions: home.questions.map((question) => ({
        id: question.id,
        question: question.question,
        answer: question.answer,
        isVisible: question.isVisible,
      })),
    },
  };
}

/** `/api/site/media/<id>` back to `<id>`. Null stays null. */
export function assetIdOf(src: string | null): string | null {
  if (src === null) return null;
  const at = src.lastIndexOf("/");
  const id = at === -1 ? src : src.slice(at + 1);
  return id === "" ? null : id;
}
