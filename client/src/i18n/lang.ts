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

/**
 * What the dashboard opens in before anybody has chosen.
 *
 * The same answer as the site's, and for the same reason: the person reading
 * it works in Arabic. The dashboard's own addresses carry no language — they
 * are bookmarked and shared as they are — so the choice is remembered in this
 * browser instead; see `rememberedAdminLang` in ./storage.
 */
export const ADMIN_DEFAULT_LANG: Lang = DEFAULT_LANG;

/**
 * The language a component rendered with no provider above it falls back to.
 *
 * English, deliberately, and it is not the dashboard's default: a component
 * mounted bare — which in practice means one mounted by a test — should read
 * in the language its assertions are written in. Every real dashboard page
 * has `AdminDocument` above it, which supplies the remembered language or
 * `ADMIN_DEFAULT_LANG`, so this value is never what a person sees.
 */
export const FALLBACK_LANG: Lang = "en";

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
