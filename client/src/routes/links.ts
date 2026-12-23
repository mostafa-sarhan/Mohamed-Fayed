import type { Lang } from "../i18n/lang";
import { pagePath, type PageKey } from "./paths";
import type { SectionId } from "./sections";

/**
 * Building the addresses the chrome links to.
 *
 * Every link and every programmatic move goes through here or through the
 * hooks in ./use-links, which is the whole point: no component writes "/ar"
 * or "/en" itself, so there is no component that can be left behind when the
 * list of languages or the shape of an address changes.
 */

/** A value of null or undefined leaves the parameter out entirely. */
export type Query = Record<string, string | null | undefined>;

function search(query: Query | undefined): string {
  if (!query) return "";

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== null && value !== undefined && value !== "") params.set(key, value);
  }

  const text = params.toString();
  return text ? `?${text}` : "";
}

/** "/ar/login?next=%2Far%2Faccount" */
export function hrefTo(lang: Lang, page: PageKey, query?: Query, hash?: string): string {
  const fragment = hash ? `#${hash}` : "";
  return `${pagePath(lang, page)}${search(query)}${fragment}`;
}

/** "/ar#price" — a section of the home page, reachable from any route. */
export function sectionHref(lang: Lang, id: SectionId): string {
  return `${pagePath(lang, "home")}#${id}`;
}
