import type { HomeContent, Question, Work } from "./content.types";
import type { Lang } from "../../i18n/lang";
import type { Pair, SavedHome } from "./site.api";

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

  const films = saved.films.filter((film) => film.isVisible);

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
          poster: film.posterSrc ?? built.works[0]?.poster ?? "",
          caption: pick(film.caption) ?? "",
          index: videoLabel(built, at),
          // The built-in films each start where they are most themselves;
          // an uploaded one has no such mark, so it starts at the beginning.
          startAt: 0,
        }));

  const scene = films.filter((film) => film.isInScene).map((film) => film.id);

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
      poster: saved.trailerPosterSrc ?? built.trailer.poster,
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
      // Only when the owner has marked exactly the three the scene needs.
      // Anything else keeps the built-in trio rather than lighting up two
      // panels and a hole.
      workIds:
        scene.length === 3 ? ([scene[0], scene[1], scene[2]] as [string, string, string]) : built.scene.workIds,
    },

    mentor: {
      ...built.mentor,
      nameLines: linesOf(pick(saved.mentorName)) ?? built.mentor.nameLines,
      body: pick(saved.mentorBio) ?? built.mentor.body,
      photo: saved.mentorPhotoSrc ?? built.mentor.photo,
      numbers: numbers.length === 0 ? built.mentor.numbers : numbers,
    },

    logos:
      logos.length === 0
        ? built.logos
        : logos.map((row, at) => ({
            id: row.id,
            src: row.src ?? "",
            alt: pick(row.name) ?? "",
            // The built-in logos carry their own size; an uploaded one is
            // given the first built-in's, so the strip keeps its rhythm and
            // the page does not shift when the picture lands.
            width: built.logos[at % Math.max(1, built.logos.length)]?.width ?? 120,
            height: built.logos[at % Math.max(1, built.logos.length)]?.height ?? 40,
          })),

    faq: {
      ...built.faq,
      items: questions.length === 0 ? built.faq.items : questions,
    },
  };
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
