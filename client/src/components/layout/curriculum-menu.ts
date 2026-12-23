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
 */
export type CurriculumModule = { title: string; summary: string };

export function curriculumModules(lang: Lang): CurriculumModule[] {
  return menu[lang];
}
