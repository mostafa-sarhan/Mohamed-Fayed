import type { HomeContent, HomeWords } from "./content.types";
import type { Lang } from "../../i18n/lang";
import { FILM_STARTS, MARK_SIZES, MENTOR_PHOTO, SCENE_ORDER } from "./shipped-files";
import type { Pair, SavedFilm, SavedHome } from "./site.api";

/**
 * The page, from what the owner has saved.
 *
 * What he saved is what is drawn. There is no older copy underneath to show
 * through: a line he has emptied is an empty line, a film he took away is
 * gone. The dashboard asks him to fill a gap before it saves, which is the
 * right place to say so. Only the software's own words come from the code.
 */
export function drawHome(words: HomeWords, saved: SavedHome, lang: Lang): HomeContent {
  const say = (pair: Pair): string => (pair[lang] ?? "").trim();

  // A film still being prepared has no address yet. It joins the page when
  // it has one, rather than standing there as a black card.
  const films = saved.films.filter((film) => film.isVisible && film.src !== null);

  return {
    ...words,

    hero: {
      ...words.hero,
      headingLines: linesOf(say(saved.heroTitle)),
      body: say(saved.heroSubtitle),
      join: say(saved.heroCtaLabel),
    },

    trailer: {
      ...words.trailer,
      src: saved.trailerSrc,
      poster: saved.trailerPosterSrc,
      ratio: saved.trailerRatio ?? null,
    },

    works: films.map((film, at) => ({
      id: film.id,
      src: film.src ?? "",
      poster: film.posterSrc ?? undefined,
      caption: say(film.caption),
      // By where it stands now, so a film moved to the front is the first.
      index: words.gallery.film(String(at + 1)),
      startAt: FILM_STARTS[film.builtIn ?? ""] ?? 0,
    })),

    scene: { ...words.scene, workIds: sceneOf(films) },

    gallery: { ...words.gallery, lead: say(saved.galleryLead) },

    audiences: {
      ...words.audiences,
      items: saved.audiences
        .map((panel, at) => ({
          id: `audience-${String(at + 1)}`,
          heading: say(panel.heading),
          body: say(panel.body),
        }))
        .filter((panel) => panel.heading !== "" && panel.body !== ""),
    },

    mentor: {
      ...words.mentor,
      nameLines: linesOf(say(saved.mentorName)),
      body: say(saved.mentorBio),
      photo: saved.mentorPhotoSrc ?? MENTOR_PHOTO,
      // A figure is shown whole or not at all: "150+" with nothing under it
      // is a number saying nothing.
      numbers: saved.numbers.flatMap(({ value, suffix, label }, at) =>
        value === null || say(label) === ""
          ? []
          : [{ id: `number-${String(at + 1)}`, value, suffix, label: say(label) }],
      ),
    },

    logos: saved.logos
      .filter((row) => row.isVisible && row.src !== null)
      .map((row) => ({
        id: row.id,
        src: row.src ?? "",
        alt: say(row.name),
        ...MARK_SIZES[row.builtIn ?? ""],
      })),

    faq: {
      ...words.faq,
      // Only in a language that has both halves of it: the other page would
      // carry a line that opens onto nothing.
      items: saved.questions
        .filter((row) => row.isVisible && say(row.question) !== "" && say(row.answer) !== "")
        .map((row) => ({ id: row.id, question: say(row.question), answer: say(row.answer) })),
    },
  };
}

/** How many films stand in the scene. */
const SCENE_FILMS = 3;

/**
 * The three for the scene: the owner's, made up to three from the rest.
 *
 * Short of three only while one of them is being prepared, and then the next
 * film stands in for it rather than leaving a hole. The site's own three keep
 * the order they were composed in, so a first save moves nothing.
 */
function sceneOf(films: SavedFilm[]): string[] {
  const marked = films.filter((film) => film.isInScene);
  const place = (film: SavedFilm): number => SCENE_ORDER.indexOf(film.builtIn ?? "");
  if (marked.length === SCENE_FILMS && marked.every((film) => place(film) !== -1)) {
    marked.sort((a, b) => place(a) - place(b));
  }

  const rest = films.filter((film) => !film.isInScene);
  return [...marked, ...rest].slice(0, SCENE_FILMS).map((film) => film.id);
}

/**
 * A headline, broken where the owner broke it.
 *
 * The design sets the hero and the mentor's name over several lines, and
 * where those lines break is a typographic decision rather than an accident
 * of width. A newline in the box is that decision; a single line is one line.
 */
export function linesOf(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}
