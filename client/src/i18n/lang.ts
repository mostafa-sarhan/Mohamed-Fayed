/**
 * The two languages the public site is published in.
 *
 * Everything that needs to know about a language — the route prefix, the
 * writing direction, the locale Intl is asked for — comes from here, so there
 * is one place to change and nothing to keep in step by hand.
 */

export const LANGS = ["ar", "en"] as const;

export type Lang = (typeof LANGS)[number];

/**
 * What a visitor with no remembered choice gets. Arabic, because the course is
 * taught in Arabic; the browser's own languages are deliberately not consulted.
 */
export const DEFAULT_LANG: Lang = "ar";

/** The dashboard is English only, in one direction, whatever the site is in. */
export const ADMIN_LANG: Lang = "en";

export function isLang(value: unknown): value is Lang {
  return value === "ar" || value === "en";
}

/** The one the switch offers, which with two languages is simply the other. */
export function otherLang(lang: Lang): Lang {
  return lang === "ar" ? "en" : "ar";
}

export type Dir = "rtl" | "ltr";

export function dirOf(lang: Lang): Dir {
  return lang === "ar" ? "rtl" : "ltr";
}

/**
 * The locale handed to Intl.
 *
 * Arabic asks for Latin digits explicitly. Egypt's default numbering system
 * for `ar` is Arabic-Indic (٤٠٠٠), and the design uses Western digits
 * throughout — in prices, counts, dates and relative times alike.
 */
export function localeOf(lang: Lang): string {
  return lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB";
}
