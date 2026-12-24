import type { HomeContent, Question, Work } from "./content.types";
import type { Lang } from "../../i18n/lang";
import type { Pair, SavedFilm, SavedHome } from "./site.api";

/**
 * The built-in page, with whatever the owner has saved laid over it.
 *
 * An overlay rather than a replacement, and that is the whole design. The
 * editor covers the parts of the page that are genuinely the owner's — the
 * headline, the films, the questions, the mentor — and leaves alone the parts
 * that are the product's: the four facts, the curriculum, the price copy, the
 * words on the buttons of the gallery. Those come from the built-in content
 * and stay correct in both languages without anybody maintaining them.
 *
 * Every field is taken only when it has something in it. An owner who clears
 * a box gets the built-in line back rather than a gap, which is the kinder of
 * the two behaviours and the only one that cannot produce an empty headline
 * on a public page.
 */
export function mergeHomeContent(built: HomeContent, saved: SavedHome, lang: Lang): HomeContent {
  const pick = (pair: Pair): string | null => {
    const value = (pair[lang] ?? "").trim();
    return value === "" ? null : value;
  };

  // A film still being prepared has no address yet. It joins the page when
  // it has one, rather than standing there as a black card.
  const films = saved.films.filter((film) => film.isVisible && film.src !== null);

  /*
   * The saved films become the gallery, if there are any.
   *
   * `index` is rebuilt from the position rather than carried: it is "Video 3"
   * said out loud, and a film moved to the front that still announced itself
   * as the third would be worse than no announcement.
   */
  const works: Work[] =
    films.length === 0
      ? built.works
      : films.map((film, at) => ({
          id: film.id,
          src: film.src ?? "",
          poster: film.posterSrc ?? undefined,
          caption: pick(film.caption) ?? "",
          index: videoLabel(built, at),
          // The built-in films each start where they are most themselves;
          // an uploaded one has no such mark, so it starts at the beginning.
          startAt: built.works.find((work) => work.id === film.builtIn)?.startAt ?? 0,
        }));

  // A question is shown only in a language that has both halves of it: the
  // other page would otherwise carry a blank line that opens onto nothing.
  const questions: Question[] = saved.questions
    .filter((row) => row.isVisible && pick(row.question) !== null && pick(row.answer) !== null)
    .map((row) => ({
      id: row.id,
      question: pick(row.question) ?? "",
      answer: pick(row.answer) ?? "",
    }));

  const logos = saved.logos.filter((row) => row.isVisible && row.src !== null);
  // A saved page always has films, so with none this one was never saved and
  // its marks are the built-in ones. After that, no marks means no marks.
  const neverSaved = saved.films.length === 0;

  /**
   * One of the two figures, kept only when it is whole.
   *
   * A figure with no value is how the owner removes one, and a figure whose
   * label is empty in this language would draw "150+" with nothing under it
   * — a number on a page saying nothing. Either way the built-in one is
   * used instead, for the same reason an empty headline falls back: a gap is
   * never the kinder of the two outcomes.
   */
  const numberAt = (at: 0 | 1) => {
    const figure = saved.numbers[at];
    const label = pick(figure.label);
    const fallback = built.mentor.numbers[at];
    if (figure.value === null || label === null || fallback === undefined) return fallback;
    return { id: fallback.id, value: figure.value, suffix: figure.suffix, label };
  };

  const numbers = [numberAt(0), numberAt(1)].filter((row) => row !== undefined);

  const audienceAt = (at: 0 | 1) => {
    const panel = saved.audiences[at];
    const heading = pick(panel.heading);
    const body = pick(panel.body);
    const fallback = built.audiences.items[at];
    if (heading === null || body === null || fallback === undefined) return fallback;
    return { id: fallback.id, heading, body };
  };

  const audiences = [audienceAt(0), audienceAt(1)].filter((row) => row !== undefined);

  return {
    ...built,

    hero: {
      ...built.hero,
      headingLines: linesOf(pick(saved.heroTitle)) ?? built.hero.headingLines,
      body: pick(saved.heroSubtitle) ?? built.hero.body,
      join: pick(saved.heroCtaLabel) ?? built.hero.join,
    },

    trailer: {
      ...built.trailer,
      src: saved.trailerSrc ?? built.trailer.src,
      // The site's own still belongs to a page with no film. Once there is
      // one, even one being prepared, the old picture is never shown for it.
      poster:
        saved.trailerPosterSrc ??
        (saved.trailerSrc === null && saved.trailerAssetId == null ? built.trailer.poster : null),
    },

    works,

    gallery: {
      ...built.gallery,
      lead: pick(saved.galleryLead) ?? built.gallery.lead,
    },

    audiences: {
      ...built.audiences,
      items: audiences.length === 0 ? built.audiences.items : audiences,
    },

    scene: {
      ...built.scene,
      workIds: films.length === 0 ? built.scene.workIds : sceneOf(films, built.scene.workIds),
    },

    mentor: {
      ...built.mentor,
      nameLines: linesOf(pick(saved.mentorName)) ?? built.mentor.nameLines,
      body: pick(saved.mentorBio) ?? built.mentor.body,
      photo: saved.mentorPhotoSrc ?? built.mentor.photo,
      numbers: numbers.length === 0 ? built.mentor.numbers : numbers,
    },

    logos:
      neverSaved && logos.length === 0
        ? built.logos
        : logos.map((row) => {
            const own = built.logos.find((logo) => logo.id === row.builtIn);
            return {
              id: row.id,
              src: row.src ?? "",
              alt: pick(row.name) ?? "",
              // Only the ones that came with the site have a size of their
              // own; anybody else's would squash an uploaded one.
              width: own?.width,
              height: own?.height,
            };
          }),

    faq: {
      ...built.faq,
      items: questions.length === 0 ? built.faq.items : questions,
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
function sceneOf(films: SavedFilm[], composed: string[]): string[] {
  const marked = films.filter((film) => film.isInScene);
  const place = (film: SavedFilm): number => composed.indexOf(film.builtIn ?? "");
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
export function linesOf(value: string | null): string[] | null {
  if (value === null) return null;

  const lines = value
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");

  return lines.length === 0 ? null : lines;
}

/**
 * "Video 3", in this page's own language.
 *
 * Taken from the built-in films rather than built from a template, so the
 * Arabic page says what the Arabic page has always said. Past the end of the
 * built-in list it falls back to the last one's wording with the number
 * swapped, which is the only way to label a tenth film without a dictionary
 * entry for it.
 */
function videoLabel(built: HomeContent, at: number): string {
  const known = built.works[at]?.index;
  if (known !== undefined) return known;

  const last = built.works.at(-1)?.index ?? "";
  const digits = /\d+/u;
  return digits.test(last) ? last.replace(digits, String(at + 1)) : String(at + 1);
}
