/**
 * Reading and writing the home page.
 *
 * Two operations and one shape. `readSite` builds what the public route and
 * the editor both receive; `saveSite` takes the same shape back and writes it
 * in a single transaction. Keeping the read and the write symmetrical is what
 * lets the editor show a live preview that is the page rather than a drawing
 * of it.
 */

import { createHash } from "node:crypto";
import { AssetStatus, Prisma, ReplyTime } from "@prisma/client";
import { prisma } from "../../../config/prisma.js";
import { isCardProviderReady } from "../../../lib/payments/card-provider.js";
import { AppError } from "../../../utils/app-error.js";
import {
  BUILT_IN_HOME,
  BUILT_IN_SETTINGS,
  builtInFilmPoster,
  builtInFilmSrc,
  builtInLogoSrc,
  STARTING_FILMS,
  STARTING_LOGOS,
  STARTING_QUESTIONS,
} from "./built-in.js";
import { refuseForeignAssets } from "./site-media.js";
import type { Pair, SiteHome, SiteSettingsView, SiteView } from "./site.types.js";

/** Where the public media route lives. The only way a visitor sees a file. */
export function publicAssetUrl(assetId: string | null | undefined): string | null {
  return assetId === null || assetId === undefined ? null : `/api/site/media/${assetId}`;
}

/** The still that belongs to a film. A different file, so a different URL. */
export function publicPosterUrl(assetId: string | null | undefined): string | null {
  return assetId === null || assetId === undefined ? null : `/api/site/media/${assetId}/poster`;
}

/** English from the old column, Arabic from the new one, neither ever null. */
function pair(en: string | null, ar: string | null): Pair {
  return { en: en ?? "", ar: ar ?? "" };
}

/**
 * The same, but falling back to the built-in copy side by side.
 *
 * For the columns the editor could not reach until now. Every one of them
 * is nullable and every existing row has NULL in all of them, so a plain
 * `pair()` would hand the editor an empty box where the live page has a
 * sentence — and the owner's first save would then wipe that sentence off
 * the public site without anybody having typed anything.
 *
 * Per language, not per field: an owner who has written the Arabic and not
 * the English keeps his Arabic and is shown the built-in English, rather
 * than losing one to the other.
 */
function pairOr(built: Pair, en: string | null, ar: string | null): Pair {
  return {
    en: en === null || en === "" ? built.en : en,
    ar: ar === null || ar === "" ? built.ar : ar,
  };
}

/**
 * Where a film and its still are fetched from.
 *
 * The still is its own file and so its own address: a browser given an MP4
 * for a `poster` draws nothing at all. And a film still being prepared has
 * no address, rather than one that would answer 404.
 */
function filesOf(row: {
  builtIn: string | null;
  asset: { id: string; status: AssetStatus; posterKey: string | null } | null;
}): { src: string | null; posterSrc: string | null } {
  if (row.builtIn !== null) {
    return { src: builtInFilmSrc(row.builtIn), posterSrc: builtInFilmPoster(row.builtIn) };
  }
  if (row.asset === null) return { src: null, posterSrc: null };
  return {
    src: row.asset.status === AssetStatus.READY ? publicAssetUrl(row.asset.id) : null,
    posterSrc: row.asset.posterKey === null ? null : publicPosterUrl(row.asset.id),
  };
}

/* -- reading --------------------------------------------------------------- */

/**
 * The home page and the settings, as everybody sees them.
 *
 * Falls back to the built-in copy field by field rather than row by row: a
 * half-filled `HomeContent` row — which is what a fresh database has after
 * the seed — should still produce a complete page, not a page with three
 * headings and five gaps.
 */
export async function readSite(): Promise<SiteView> {
  const [home, films, logos, questions, settings, socials] = await Promise.all([
    prisma.homeContent.findUnique({
      where: { id: "home" },
      include: { heroMedia: { select: { id: true, status: true, posterKey: true } } },
    }),
    prisma.showcaseItem.findMany({
      orderBy: { position: "asc" },
      include: { asset: { select: { id: true, status: true, posterKey: true } } },
    }),
    prisma.clientLogo.findMany({ orderBy: { position: "asc" } }),
    prisma.faqItem.findMany({ orderBy: { position: "asc" } }),
    prisma.siteSettings.findUnique({ where: { id: "site" } }),
    prisma.socialLink.findMany({ orderBy: { position: "asc" } }),
  ]);

  const built = BUILT_IN_HOME;
  const trailer = home?.heroMedia ?? null;

  /*
   * Until the owner's first save there are no film rows at all, and the page
   * is showing the films and the marks it came with. A saved page always has
   * at least three films, so "no films" can only mean "never saved" — and
   * from then on an empty row of marks is the owner's decision, not a gap.
   */
  const neverSaved = films.length === 0;

  const theHome: SiteHome = {
    heroKicker: home === null ? built.heroKicker : pairOr(built.heroKicker, home.heroKicker, home.heroKickerAr),
    heroTitle: home === null ? built.heroTitle : pairOr(built.heroTitle, home.heroTitle, home.heroTitleAr),
    heroSubtitle:
      home === null ? built.heroSubtitle : pairOr(built.heroSubtitle, home.heroSubtitle, home.heroSubtitleAr),
    heroCtaLabel:
      home === null ? built.heroCtaLabel : pairOr(built.heroCtaLabel, home.heroCtaLabel, home.heroCtaLabelAr),
    mentorName: home === null ? built.mentorName : pairOr(built.mentorName, home.mentorName, home.mentorNameAr),
    mentorRole: home === null ? built.mentorRole : pair(home.mentorRole, home.mentorRoleAr),
    mentorBio: home === null ? built.mentorBio : pairOr(built.mentorBio, home.mentorBio, home.mentorBioAr),
    footerDescription:
      home === null
        ? built.footerDescription
        : pairOr(built.footerDescription, home.footerDescription, home.footerDescriptionAr),

    galleryLead:
      home === null
        ? built.galleryLead
        : pairOr(built.galleryLead, home.galleryLead, home.galleryLeadAr),

    /*
     * The two panels and the two figures, each falling back on its own.
     *
     * Field by field rather than "saved or built-in as a block": the owner
     * who rewrites the first panel and leaves the second alone should keep
     * the second, not lose it to a half-empty row.
     */
    audiences: [
      {
        heading:
          home === null
            ? built.audiences[0].heading
            : pairOr(built.audiences[0].heading, home.audienceOneHeading, home.audienceOneHeadingAr),
        body:
          home === null
            ? built.audiences[0].body
            : pairOr(built.audiences[0].body, home.audienceOneBody, home.audienceOneBodyAr),
      },
      {
        heading:
          home === null
            ? built.audiences[1].heading
            : pairOr(built.audiences[1].heading, home.audienceTwoHeading, home.audienceTwoHeadingAr),
        body:
          home === null
            ? built.audiences[1].body
            : pairOr(built.audiences[1].body, home.audienceTwoBody, home.audienceTwoBodyAr),
      },
    ],

    numbers: [
      {
        // The same rule, read as "has the owner set this one?". A figure
        // the owner really did remove is saved as 0, not as NULL.
        value: home?.numberOneValue ?? built.numbers[0].value,
        suffix: home?.numberOneSuffix ?? built.numbers[0].suffix,
        label:
          home === null
            ? built.numbers[0].label
            : pairOr(built.numbers[0].label, home.numberOneLabel, home.numberOneLabelAr),
      },
      {
        // The same rule, read as "has the owner set this one?". A figure
        // the owner really did remove is saved as 0, not as NULL.
        value: home?.numberTwoValue ?? built.numbers[1].value,
        suffix: home?.numberTwoSuffix ?? built.numbers[1].suffix,
        label:
          home === null
            ? built.numbers[1].label
            : pairOr(built.numbers[1].label, home.numberTwoLabel, home.numberTwoLabelAr),
      },
    ],

    // Nothing to play until it has been prepared; the still stands meanwhile.
    trailerSrc: trailer?.status === AssetStatus.READY ? publicAssetUrl(trailer.id) : null,
    trailerAssetId: trailer?.id ?? null,
    // The owner's own still, or else the one taken from the film itself.
    trailerPosterSrc:
      publicAssetUrl(home?.trailerPosterAssetId) ??
      (trailer === null || trailer.posterKey === null ? null : publicPosterUrl(trailer.id)),
    trailerPosterAssetId: home?.trailerPosterAssetId ?? null,
    mentorPhotoSrc: publicAssetUrl(home?.mentorPhotoAssetId),

    films: neverSaved
      ? STARTING_FILMS
      : films.map((row) => ({
          id: row.id,
          builtIn: row.builtIn,
          assetId: row.assetId,
          caption: pair(row.caption ?? row.title, row.captionAr ?? row.titleAr),
          isVisible: row.isVisible,
          isInScene: row.isInScene,
          ...filesOf(row),
        })),

    logos:
      neverSaved && logos.length === 0
        ? STARTING_LOGOS
        : logos.map((row) => ({
            id: row.id,
            builtIn: row.builtIn,
            assetId: row.assetId,
            name: pair(row.name, row.nameAr),
            isVisible: row.isVisible,
            src: row.builtIn === null ? publicAssetUrl(row.assetId) : builtInLogoSrc(row.builtIn),
          })),

    questions:
      questions.length === 0
        ? STARTING_QUESTIONS
        : questions.map((row) => ({
            id: row.id,
            question: pair(row.question, row.questionAr),
            answer: pair(row.answer, row.answerAr),
            isVisible: row.isVisible,
          })),
  };

  const theSettings: SiteSettingsView =
    settings === null
      ? BUILT_IN_SETTINGS
      : {
          whatsappNumber: settings.whatsappNumber,
          supportEmail: settings.supportEmail,
          instapayHandle: settings.instapayHandle,
          replyTime: settings.replyTime,
          isRegistrationOpen: settings.isRegistrationOpen,
          isCardPaymentOn: settings.isCardPaymentOn,
          // The owner's switch AND a provider on the server. Both, every
          // time this is read, so the day the provider is wired up every
          // page that asks starts offering cards without being changed.
          cardPaymentAvailable: settings.isCardPaymentOn && isCardProviderReady(),
          isInstapayOn: settings.isInstapayOn,
          address: pair(settings.addressEn, settings.addressAr),
          socials: socials
            .filter((row) => row.isVisible)
            .map((row) => ({ platform: row.platform, url: row.url, isVisible: row.isVisible })),
        };

  return {
    home: theHome,
    settings: theSettings,
    savedAt: home?.updatedAt.toISOString() ?? null,
  };
}

/**
 * A tag for the answer, so a visitor's browser can skip the body.
 *
 * Hashed from the answer itself rather than from `updatedAt`: a logo that
 * changed visibility moves no timestamp on `HomeContent`, and an ETag that
 * missed that would serve the old page until something else was edited.
 */
export function etagFor(view: SiteView): string {
  const hash = createHash("sha256").update(JSON.stringify(view)).digest("base64url");
  return `"${hash.slice(0, 27)}"`;
}

/* -- writing --------------------------------------------------------------- */

export type SaveInput = {
  home: {
    heroKicker: Pair;
    heroTitle: Pair;
    heroSubtitle: Pair;
    heroCtaLabel: Pair;
    mentorName: Pair;
    mentorRole: Pair;
    mentorBio: Pair;
    footerDescription: Pair;
    galleryLead: Pair;
    audiences: [SaveAudience, SaveAudience];
    numbers: [SaveNumber, SaveNumber];
    trailerAssetId: string | null;
    trailerPosterAssetId: string | null;
    mentorPhotoAssetId: string | null;
    /**
     * The films, in the order they are to appear.
     *
     * A row with no `id` is new and is created from its `assetId`; a row
     * that exists and is left out of this array is deleted. The array is
     * the page, in other words, rather than a list of edits to it — which
     * is what lets the editor reorder by moving items and save without
     * having to describe what moved.
     */
    films: SaveFilm[];
    logos: SaveLogo[];
    questions: SaveQuestion[];
  };
  /** The `savedAt` the editor was shown. Null only for a page never saved. */
  savedAt: string | null;
};

export type SaveAudience = { heading: Pair; body: Pair };
export type SaveNumber = { value: number | null; suffix: string; label: Pair };

/** An existing row carries its id; a new one the upload, or the starting file, it is of. */
export type SaveFilm = {
  id: string | null;
  assetId: string | null;
  builtIn: string | null;
  caption: Pair;
  isVisible: boolean;
  isInScene: boolean;
};
export type SaveLogo = {
  id: string | null;
  assetId: string | null;
  builtIn: string | null;
  name: Pair;
  isVisible: boolean;
};
export type SaveQuestion = {
  id: string | null;
  question: Pair;
  answer: Pair;
  isVisible: boolean;
};

/** Which boxes must have words in them, in both languages, to save at all. */
const REQUIRED = [
  ["heroKicker", "the opening line"],
  ["heroTitle", "the headline"],
  ["heroCtaLabel", "the join button"],
  ["mentorName", "the mentor's name"],
  ["footerDescription", "the footer description"],
] as const;

/** How many films light up in the dark scene. The design's three. */
export const SCENE_FILMS = 3;

/**
 * Save the whole page at once.
 *
 * One transaction, for a reason worth stating: the page is read as a whole by
 * everybody who visits, and a half-applied save — the English headline
 * changed, the Arabic one not yet — is a page that is wrong in public. Either
 * all of it lands or none of it does.
 */
export async function saveSite(input: SaveInput, byUserId: string): Promise<SiteView> {
  /*
   * Every file this save points at must be one uploaded for the home page.
   *
   * **First**, before the page is even checked for empty boxes. This is the
   * paywall's edge, not a tidiness rule: `public-media.ts` serves, to
   * anybody at all, whatever the home page points at — so the moment a row
   * could point at a lesson's video, that video is public. A request
   * carrying one is refused as that, and is never told instead that it is
   * missing a caption, which would be a true but useless answer to a
   * question nobody should be asking. See `site-media.ts`.
   */
  await refuseForeignAssets([
    input.home.trailerAssetId,
    input.home.trailerPosterAssetId,
    input.home.mentorPhotoAssetId,
    ...input.home.films.map((film) => film.assetId),
    ...input.home.logos.map((logo) => logo.assetId),
  ]);

  const problems = whatIsMissing(input);
  if (problems.length > 0) {
    throw new AppError(422, "INCOMPLETE", problems.join(" "), { problems });
  }

  const current = await prisma.homeContent.findUnique({
    where: { id: "home" },
    select: { updatedAt: true },
  });

  /*
   * Somebody else saved while this editor was open.
   *
   * Refused rather than merged. Two people editing a marketing page at once
   * is rare; one of them silently losing an afternoon to a last-write-wins
   * save is the kind of thing nobody ever quite believes happened.
   */
  const live = current?.updatedAt.toISOString() ?? null;
  if (live !== input.savedAt) {
    throw new AppError(
      409,
      "CHANGED_ELSEWHERE",
      "The page was saved somewhere else while this was open. Reload to see it.",
    );
  }

  const home = input.home;

  await prisma.$transaction(async (tx) => {
    await tx.homeContent.upsert({
      where: { id: "home" },
      create: {
        id: "home",
        ...englishOf(home),
        ...arabicOf(home),
        heroMediaAssetId: home.trailerAssetId,
        trailerPosterAssetId: home.trailerPosterAssetId,
        mentorPhotoAssetId: home.mentorPhotoAssetId,
      },
      update: {
        ...englishOf(home),
        ...arabicOf(home),
        heroMediaAssetId: home.trailerAssetId,
        trailerPosterAssetId: home.trailerPosterAssetId,
        mentorPhotoAssetId: home.mentorPhotoAssetId,
      },
    });

    /*
     * The three lists, each replaced by what the editor sent.
     *
     * Deleted first, then created or updated in array order. Order comes
     * from the array, not from a number the editor sends: the list on
     * screen is the order, and nothing in between can disagree.
     *
     * Deleting first matters. `position` has no unique constraint today,
     * but a save that moved a film from third to first while a row still
     * held the old first place would be relying on that; doing the removals
     * before the writes means the surviving rows are renumbered from a
     * clean slate either way.
     */
    await tx.showcaseItem.deleteMany({ where: { id: { notIn: keptIds(home.films) } } });
    await tx.clientLogo.deleteMany({ where: { id: { notIn: keptIds(home.logos) } } });
    await tx.faqItem.deleteMany({ where: { id: { notIn: keptIds(home.questions) } } });

    for (const [index, film] of home.films.entries()) {
      const data = {
        caption: film.caption.en,
        captionAr: film.caption.ar,
        isVisible: film.isVisible,
        isInScene: film.isInScene,
        position: index + 1,
      };

      if (film.id === null) {
        // A new film. `title` is the old column the caption used to live
        // in; it is still non-null in the schema, so it is kept in step.
        await tx.showcaseItem.create({
          data: {
            ...data,
            title: film.caption.en,
            titleAr: film.caption.ar,
            ...fileOf(film),
          },
        });
      } else {
        await tx.showcaseItem.update({ where: { id: film.id }, data });
      }
    }

    for (const [index, logo] of home.logos.entries()) {
      const data = {
        name: logo.name.en,
        nameAr: logo.name.ar,
        isVisible: logo.isVisible,
        position: index + 1,
      };

      if (logo.id === null) {
        await tx.clientLogo.create({
          data: { ...data, ...fileOf(logo) },
        });
      } else {
        await tx.clientLogo.update({ where: { id: logo.id }, data });
      }
    }

    for (const [index, question] of home.questions.entries()) {
      const data = {
        question: question.question.en,
        questionAr: question.question.ar,
        answer: question.answer.en,
        answerAr: question.answer.ar,
        isVisible: question.isVisible,
        position: index + 1,
      };

      if (question.id === null) {
        await tx.faqItem.create({ data });
      } else {
        await tx.faqItem.update({ where: { id: question.id }, data });
      }
    }
  });

  void byUserId;
  return readSite();
}

/**
 * Every reason this cannot be saved, named so the editor can point at it.
 *
 * All of them at once rather than the first: an owner who fixes one empty box
 * and is told about the next one, five times, has been made to do the work
 * the computer was supposed to do.
 */
export function whatIsMissing(input: SaveInput): string[] {
  const problems: string[] = [];
  const home = input.home as unknown as Record<string, Pair>;

  for (const [field, what] of REQUIRED) {
    const value = home[field];
    const enEmpty = (value?.en ?? "").trim() === "";
    const arEmpty = (value?.ar ?? "").trim() === "";

    if (enEmpty && arEmpty) problems.push(`${what} is empty in both languages.`);
    else if (enEmpty) problems.push(`${what} is empty in English.`);
    else if (arEmpty) problems.push(`${what} is empty in Arabic.`);
  }

  for (const film of input.home.films) {
    if (film.caption.en.trim() === "" || film.caption.ar.trim() === "") {
      problems.push(`A film has no caption in one of the languages.`);
      break;
    }
  }

  for (const question of input.home.questions) {
    const incomplete =
      question.question.en.trim() === "" ||
      question.question.ar.trim() === "" ||
      question.answer.en.trim() === "" ||
      question.answer.ar.trim() === "";
    if (incomplete) {
      problems.push(`A question is missing its wording in one of the languages.`);
      break;
    }
  }

  const inScene = input.home.films.filter((film) => film.isInScene && film.isVisible).length;
  if (inScene !== SCENE_FILMS) {
    problems.push(
      `The dark scene lights up exactly ${String(SCENE_FILMS)} films; ${String(inScene)} are marked.`,
    );
  }

  return problems;
}

/** The one file a new row is of. The schema has already refused none or two. */
function fileOf(row: { assetId: string | null; builtIn: string | null }) {
  if (row.builtIn !== null) return { builtIn: row.builtIn };
  if (row.assetId !== null) return { assetId: row.assetId };
  throw new AppError(422, "INCOMPLETE", "A new row needs its file.");
}

/**
 * The ids in this list that already exist. Everything else goes.
 *
 * A new row has no id yet, so it is simply absent from the list of ones to
 * keep — and `notIn: []` is `true` for every row, which is exactly right
 * when the owner has deleted them all.
 */
function keptIds(rows: { id: string | null }[]): string[] {
  return rows.flatMap((row) => (row.id === null ? [] : [row.id]));
}

function englishOf(home: SaveInput["home"]) {
  return {
    heroKicker: home.heroKicker.en,
    heroTitle: home.heroTitle.en,
    heroSubtitle: home.heroSubtitle.en,
    heroCtaLabel: home.heroCtaLabel.en,
    mentorName: home.mentorName.en,
    mentorRole: home.mentorRole.en,
    mentorBio: home.mentorBio.en,
    footerDescription: home.footerDescription.en,
    galleryLead: home.galleryLead.en,
    audienceOneHeading: home.audiences[0].heading.en,
    audienceOneBody: home.audiences[0].body.en,
    audienceTwoHeading: home.audiences[1].heading.en,
    audienceTwoBody: home.audiences[1].body.en,
    numberOneValue: home.numbers[0].value,
    numberOneSuffix: home.numbers[0].suffix,
    numberOneLabel: home.numbers[0].label.en,
    numberTwoValue: home.numbers[1].value,
    numberTwoSuffix: home.numbers[1].suffix,
    numberTwoLabel: home.numbers[1].label.en,
  };
}

function arabicOf(home: SaveInput["home"]) {
  return {
    heroKickerAr: home.heroKicker.ar,
    heroTitleAr: home.heroTitle.ar,
    heroSubtitleAr: home.heroSubtitle.ar,
    heroCtaLabelAr: home.heroCtaLabel.ar,
    mentorNameAr: home.mentorName.ar,
    mentorRoleAr: home.mentorRole.ar,
    mentorBioAr: home.mentorBio.ar,
    footerDescriptionAr: home.footerDescription.ar,
    galleryLeadAr: home.galleryLead.ar,
    audienceOneHeadingAr: home.audiences[0].heading.ar,
    audienceOneBodyAr: home.audiences[0].body.ar,
    audienceTwoHeadingAr: home.audiences[1].heading.ar,
    audienceTwoBodyAr: home.audiences[1].body.ar,
    numberOneLabelAr: home.numbers[0].label.ar,
    numberTwoLabelAr: home.numbers[1].label.ar,
  };
}

/* -- the settings half ------------------------------------------------------ */

export type SettingsInput = {
  whatsappNumber: string | null;
  supportEmail: string | null;
  instapayHandle: string | null;
  replyTime: ReplyTime | null;
  isRegistrationOpen: boolean;
  isCardPaymentOn: boolean;
  isInstapayOn: boolean;
  address: { en: string; ar: string };
  socials: { platform: string; url: string }[];
};

export async function saveSettings(input: SettingsInput): Promise<SiteSettingsView> {
  await prisma.$transaction(async (tx) => {
    await tx.siteSettings.upsert({
      where: { id: "site" },
      create: {
        id: "site",
        brandName: "Mohamed Fayed",
        whatsappNumber: input.whatsappNumber,
        supportEmail: input.supportEmail,
        instapayHandle: input.instapayHandle,
        replyTime: input.replyTime,
        isRegistrationOpen: input.isRegistrationOpen,
        isCardPaymentOn: input.isCardPaymentOn,
        isInstapayOn: input.isInstapayOn,
        addressEn: input.address.en,
        addressAr: input.address.ar,
      },
      update: {
        whatsappNumber: input.whatsappNumber,
        supportEmail: input.supportEmail,
        instapayHandle: input.instapayHandle,
        replyTime: input.replyTime,
        isRegistrationOpen: input.isRegistrationOpen,
        isCardPaymentOn: input.isCardPaymentOn,
        isInstapayOn: input.isInstapayOn,
        addressEn: input.address.en,
        addressAr: input.address.ar,
      },
    });

    /*
     * The social links, replaced wholesale.
     *
     * Deleting and re-creating rather than reconciling: there are at most
     * seven of them, they have no history worth keeping, and the alternative
     * is a three-way merge for a list somebody retypes once a year. The
     * transaction is what makes it safe.
     */
    await tx.socialLink.deleteMany({});
    for (const [index, social] of input.socials.entries()) {
      await tx.socialLink.create({
        data: {
          platform: social.platform as Prisma.SocialLinkCreateInput["platform"],
          url: social.url,
          position: index + 1,
        },
      });
    }
  });

  return (await readSite()).settings;
}
