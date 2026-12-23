import { createContext } from "react";
import { ADMIN_LANG, dirOf, localeOf, type Dir, type Lang } from "./lang";
import { DICTIONARIES } from "./dictionaries";
import type { Dictionary } from "./types";

export type LanguageValue = {
  lang: Lang;
  dir: Dir;
  /** For Intl. Arabic asks for Latin digits; see localeOf. */
  locale: string;
  /** The dictionary for this language. */
  t: Dictionary;
};

/**
 * English, and a real dictionary rather than a throwing stub.
 *
 * There is exactly one thing in this app outside the provider, and it is the
 * dashboard: it has no language in its address, no switch and no Arabic, and
 * the few shared helpers it borrows from the public side — the page title,
 * above all — must keep saying "Mohamed Fayed" rather than picking up the
 * site's default. English is also the right answer for a component mounted
 * bare in a test.
 */
export const LanguageContext = createContext<LanguageValue>({
  lang: ADMIN_LANG,
  dir: dirOf(ADMIN_LANG),
  locale: localeOf(ADMIN_LANG),
  t: DICTIONARIES[ADMIN_LANG],
});
