import { adminRequest } from "./admin.api";
import type { SavedHome, SavedSettings, SavedSite } from "../home/site.api";
import type { PreviewPart } from "../home/preview-frame";
import type { AdminDictionary } from "../../i18n/types";

/** The wording, in whichever language the page is being read in. */
type MissingWords = AdminDictionary["admin"]["home"]["missing"];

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
    /** What to draw for each, and how the trailer is getting on. Never sent. */
    trailer: FileState;
    trailerPosterAssetId: string | null;
    trailerPosterSrc: string | null;
    /**
     * The film's shape, so the preview's frame is the page's frame. Measured
     * by the server when it prepares the film, so one sent a moment ago has
     * none yet. Never sent back.
     */
    trailerRatio: number | null;
    mentorPhotoAssetId: string | null;
    mentorPhotoSrc: string | null;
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
 * How a film stands, for drawing it. Never sent back.
 *
 * A film just chosen plays from the owner's own computer (`src` is then a
 * `blob:` address) while the server prepares its copy, so he sees it on the
 * page at once rather than after a wait.
 */
export type FileState = {
  /** The upload this is, or null for one that came with the site. */
  fileId: string | null;
  src: string | null;
  posterSrc: string | null;
  state: "ready" | "preparing" | "failed";
  /** 0 to 100, while it is being prepared. */
  percent: number;
};

/**
 * A row in one of the three lists.
 *
 * `id` is null for a row the owner has just added and that the server has
 * never seen; `assetId` is the file it was made from, and is null for a row
 * that already exists; `builtIn` names a film the site came with, on a page
 * that has never been saved. Exactly one of the three, which is what the
 * server's schema insists on — a row claiming two leaves it choosing between
 * two meanings of the same request.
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
  builtIn: string | null;
  /** The site's own film this is of, saved or not. Never sent. */
  startsAs: string | null;
  caption: { en: string; ar: string };
  isVisible: boolean;
  isInScene: boolean;
  film: FileState;
};

export type EditLogo = {
  rowId: string;
  id: string | null;
  assetId: string | null;
  builtIn: string | null;
  /** As for a film. Never sent. */
  startsAs: string | null;
  name: { en: string; ar: string };
  isVisible: boolean;
  /** Never sent. */
  src: string | null;
};

export type EditQuestion = {
  rowId: string;
  id: string | null;
  question: { en: string; ar: string };
  answer: { en: string; ar: string };
  isVisible: boolean;
};

export function putHome(save: HomeSave): Promise<SavedSite> {
  // What is only for drawing stays here; the server refuses a field it does
  // not know.
  const home: Partial<HomeSave["home"]> & Pick<HomeSave["home"], "films" | "logos" | "questions"> =
    { ...save.home };
  delete home.trailer;
  delete home.trailerPosterSrc;
  delete home.trailerRatio;
  delete home.mentorPhotoSrc;

  return adminRequest<SavedSite>("/site/home", {
    method: "PUT",
    body: {
      savedAt: save.savedAt,
      home: {
        ...home,
        films: home.films.map(({ id, assetId, builtIn, caption, isVisible, isInScene }) => ({
          id,
          assetId,
          builtIn,
          caption,
          isVisible,
          isInScene,
        })),
        logos: home.logos.map(({ id, assetId, builtIn, name, isVisible }) => ({
          id,
          assetId,
          builtIn,
          name,
          isVisible,
        })),
        questions: home.questions.map(({ id, question, answer, isVisible }) => ({
          id,
          question,
          answer,
          isVisible,
        })),
      },
    },
  });
}

/** How the server is getting on with a film that was just sent. */
export function getFilmProgress(
  assetId: string,
): Promise<{ status: string; percent: number; hasPoster: boolean }> {
  return adminRequest(`/site/media/${assetId}/progress`);
}

/*
 * Where the editor fetches a file it is showing.
 *
 * The owner's route, not the public one. The public route answers only for a
 * file the *saved* page points at, so a picture uploaded a moment ago — which
 * is exactly the one the owner wants to look at — would come back 404 until
 * the page were saved.
 */
export const ownerSrc = (assetId: string): string => `/api/admin/site/media/${assetId}`;
export const ownerPoster = (assetId: string): string => `${ownerSrc(assetId)}/poster`;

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
  if (home.films.some((f) => f.id === null && f.assetId === null && f.builtIn === null)) {
    problems.push(words.filmNeedsFile);
  }
  // One the server could not read. Saved, it would be a gap on the page.
  if (home.trailer.state === "failed" || home.films.some((f) => f.film.state === "failed")) {
    problems.push(words.filmFailed);
  }
  if (home.logos.some((l) => l.id === null && l.assetId === null && l.builtIn === null)) {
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

  const inScene = home.films.filter((f) => f.isInScene && f.isVisible).length;
  if (inScene !== SCENE_FILMS) {
    const numbers = new Intl.NumberFormat(locale);
    problems.push(words.sceneCount(numbers.format(SCENE_FILMS), numbers.format(inScene)));
  }

  return problems;
}

/** The saved shape, turned into what a save sends. */
export function toSave(site: SavedSite, before?: HomeSave | null): HomeSave {
  const home = site.home;

  /*
   * A film saved while it was still being prepared comes back with nothing to
   * draw. The editor was drawing it a moment ago, so it goes on doing that.
   */
  const drawn = new Map<string, FileState>();
  for (const film of before ? [before.home.trailer, ...before.home.films.map((f) => f.film)] : []) {
    if (film.fileId !== null) drawn.set(film.fileId, film);
  }
  const stateOf = (
    fileId: string | null,
    src: string | null,
    posterSrc: string | null,
  ): FileState => {
    if (fileId === null || src !== null) {
      return { fileId, src, posterSrc, state: "ready", percent: 100 };
    }
    return (
      drawn.get(fileId) ?? { fileId, src: null, posterSrc, state: "preparing", percent: 0 }
    );
  };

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
      trailerAssetId: home.trailerAssetId ?? assetIdOf(home.trailerSrc),
      trailer: stateOf(
        home.trailerAssetId ?? assetIdOf(home.trailerSrc),
        home.trailerSrc,
        home.trailerPosterSrc,
      ),
      trailerPosterAssetId: home.trailerPosterAssetId ?? null,
      // One taken from the film goes with the film; only his own stays on.
      trailerPosterSrc: home.trailerPosterAssetId == null ? null : home.trailerPosterSrc,
      trailerRatio: home.trailerRatio ?? null,
      mentorPhotoAssetId: assetIdOf(home.mentorPhotoSrc),
      mentorPhotoSrc: home.mentorPhotoSrc,
      films: home.films.map((film) => ({
        rowId: film.id,
        ...rowOf(film),
        caption: film.caption,
        isVisible: film.isVisible,
        isInScene: film.isInScene,
        film: stateOf(film.assetId ?? null, film.src, film.posterSrc),
      })),
      logos: home.logos.map((logo) => ({
        rowId: logo.id,
        ...rowOf(logo),
        name: logo.name,
        isVisible: logo.isVisible,
        src: logo.src,
      })),
      questions: home.questions.map((question) => ({
        rowId: question.id,
        // One of the questions the site came with has no row to its name yet.
        id: question.id.startsWith("question-") ? null : question.id,
        question: question.question,
        answer: question.answer,
        isVisible: question.isVisible,
      })),
    },
  };
}

/**
 * What names a row in a save. It exists already and so brings no file —
 * unless its name is its own file's, which is how the server hands over the
 * films and marks of a page that has never been saved.
 */
function rowOf(row: { id: string; builtIn?: string | null }) {
  const startsAs = row.builtIn ?? null;
  return startsAs === row.id
    ? { id: null, assetId: null, builtIn: startsAs, startsAs }
    : { id: row.id, assetId: null, builtIn: null, startsAs };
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

/* -- what is still empty ---------------------------------------------------- */

/**
 * The boxes with nothing in them in one language, in the page's order.
 *
 * Every box the editor shows is one a visitor reads, so an empty one is
 * marked on its language's tab and opened when the owner presses Save, rather
 * than being described to him in a sentence he has to go looking with.
 */
export function emptyBoxes(
  home: HomeSave["home"],
  lang: "en" | "ar",
): { part: PreviewPart; box: string }[] {
  const boxes: [PreviewPart, string, { en: string; ar: string }][] = [
    ["opening", "hero-title", home.heroTitle],
    ["opening", "hero-sub", home.heroSubtitle],
    ["opening", "hero-cta", home.heroCtaLabel],
    ...home.films.map((f): [PreviewPart, string, typeof f.caption] => [
      "work",
      `film-${f.rowId}`,
      f.caption,
    ]),
    ["work", "gallery-lead", home.galleryLead],
    ...home.audiences.flatMap((a, at): [PreviewPart, string, typeof a.body][] => [
      ["audiences", `audience-${String(at)}-heading`, a.heading],
      ["audiences", `audience-${String(at)}-body`, a.body],
    ]),
    ["mentor", "mentor-name", home.mentorName],
    ["mentor", "mentor-bio", home.mentorBio],
    ...home.numbers.map((n, at): [PreviewPart, string, typeof n.label] => [
      "mentor",
      `number-${String(at)}-label`,
      n.label,
    ]),
    ...home.questions.flatMap((q): [PreviewPart, string, typeof q.answer][] => [
      ["questions", `q-${q.rowId}`, q.question],
      ["questions", `a-${q.rowId}`, q.answer],
    ]),
  ];

  return boxes
    .filter(([, , words]) => words[lang].trim() === "")
    .map(([part, box]) => ({ part, box }));
}
