import type { Lang } from "../../i18n/lang";
import menu from "./curriculum-menu.json";

/**
 * The eight modules the curriculum menu lists, in both languages.
 *
 * The text is the course's own and comes from designs/languages as a plain
 * JSON file, which is how it arrived and how it will arrive again when a
 * module is renamed: the next stage reads this from the dashboard, and until
 * then it is one file to replace rather than eight strings to find in a
 * dictionary. That is also why it is not in src/i18n — it is content, not
 * interface wording.
 *
 * The navbar's menu and the home page's curriculum section read the same
 * eight modules from here. The menu uses the title and the summary; the home
 * page also opens each one and shows `points` and `outcome`. Two lists would
 * be two lists to keep in step, and the one that was not the navbar's would
 * be the one nobody noticed had gone stale.
 */
export type CurriculumModule = {
  title: string;
  summary: string;
  /** What the module covers, as the design's list under the summary. */
  points: string[];
  /** The one line under "what you leave with". */
  outcome: string;
};

export function curriculumModules(lang: Lang): CurriculumModule[] {
  return menu[lang];
}
