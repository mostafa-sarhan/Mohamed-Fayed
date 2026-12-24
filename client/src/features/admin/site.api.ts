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
    galleryLead: { en: string; ar: string };
    audiences: [EditAudience, EditAudience];
    numbers: [EditNumber, EditNumber];
    trailerAssetId: string | null;
    trailerPosterAssetId: string | null;
    mentorPhotoAssetId: string | null;
    films: EditFilm[];
    logos: EditLogo[];
    questions: EditQuestion[];
  };
};

export type EditAudience = {
  heading: { en: string; ar: string };
  body: { en: string; ar: string };
};

export type EditNumber = {
  value: number | null;
  suffix: string;
  label: { en: string; ar: string };
};

/**
 * A row in one of the three lists.
 *
 * `id` is null for a row the owner has just added and that the server has
 * never seen; `assetId` is the file it was made from, and is null for a row
 * that already exists. Exactly one of the two, which is what the server's
 * schema insists on — a row claiming both leaves it choosing between two
 * meanings of the same request.
 *
 * `src` and `status` are not sent back. They are what the server last said
 * about the file, kept so the editor can draw the picture and show a film
 * still being prepared.
 */
export type EditFilm = {
  /**
   * This row's identity in the editor, which is not the server's.
   *
   * React needs a stable key for a list that is reordered and added to, and
   * `id` cannot be it: a row the owner has just added has no id until the
   * page is saved, and using the index instead would make a dragged row
   * take the previous occupant's state with it. Minted on the client, never
   * sent, and never read back.
   */
  rowId: string;
  id: string | null;
  assetId: string | null;
  caption: { en: string; ar: string };
  isVisible: boolean;
  isInScene: boolean;
  src?: string | null;
  posterSrc?: string | null;
  /** True while the server is still turning the upload into a loop. */
  preparing?: boolean;
};

export type EditLogo = {
  rowId: string;
  id: string | null;
  assetId: string | null;
  name: { en: string; ar: string };
  isVisible: boolean;
  src?: string | null;
};

export type EditQuestion = {
  rowId: string;
  id: string | null;
  question: { en: string; ar: string };
  answer: { en: string; ar: string };
  isVisible: boolean;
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
  /** Where the business is, per language. Both optional. */
  address: { en: string; ar: string };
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

  /*
   * A row the owner added but never gave a file to.
   *
   * The server refuses it too — it is the row that is neither an existing
   * one nor a new one — but being told here means the owner is not made to
   * wait for a round trip to learn that the empty card they added three
   * minutes ago is the thing stopping the save.
   */
  if (home.films.some((f) => f.id === null && f.assetId === null)) {
    problems.push(words.filmNeedsFile);
  }
  if (home.logos.some((l) => l.id === null && l.assetId === null)) {
    problems.push(words.logoNeedsFile);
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
      galleryLead: home.galleryLead,
      audiences: home.audiences,
      numbers: home.numbers,
      // Read back out of the public URL the server handed over: the editor
      // never sees a storage key, and does not need one.
      trailerAssetId: assetIdOf(home.trailerSrc),
      trailerPosterAssetId: assetIdOf(home.trailerPosterSrc),
      mentorPhotoAssetId: assetIdOf(home.mentorPhotoSrc),
      films: home.films.map((film) => ({
        rowId: film.id,
        id: film.id,
        // It exists already, so it brings no new file.
        assetId: null,
        caption: film.caption,
        isVisible: film.isVisible,
        isInScene: film.isInScene,
        src: film.src,
        posterSrc: film.posterSrc,
        // No film yet means the server is still preparing it.
        preparing: film.src === null,
      })),
      logos: home.logos.map((logo) => ({
        rowId: logo.id,
        id: logo.id,
        assetId: null,
        name: logo.name,
        isVisible: logo.isVisible,
        src: logo.src,
      })),
      questions: home.questions.map((question) => ({
        rowId: question.id,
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


/**
 * A fresh identity for a row the owner has just added.
 *
 * `crypto.randomUUID` where it exists, which is everywhere this dashboard
 * runs, with a counter behind it for the test environment and for an
 * insecure origin, where the API is not exposed. It never leaves the
 * browser, so uniqueness within one editing session is all it has to be.
 */
let minted = 0;
export function newRowId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  minted += 1;
  return `row-${String(minted)}`;
}
