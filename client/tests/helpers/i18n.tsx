import type { ReactNode } from "react";
import { LanguageProvider } from "../../src/i18n/LanguageProvider";
import type { Lang } from "../../src/i18n/lang";

/** The locale the English dictionary formats numbers and dates in. */
export const EN_LOCALE = "en-GB";
export const AR_LOCALE = "ar-EG-u-nu-latn";

/**
 * The language a test's pages are rendered in.
 *
 * The app puts this around every public route, so a test that mounts a page
 * directly has to as well. English by default, because that is what these
 * tests were written against and what their assertions read.
 */
export function WithLanguage({ lang = "en", children }: { lang?: Lang; children: ReactNode }) {
  return <LanguageProvider lang={lang}>{children}</LanguageProvider>;
}
