import { DEFAULT_LANG, isLang, type Lang } from "./lang";

/**
 * The language this browser was last reading the site in.
 *
 * Every call is wrapped: in private mode, with cookies blocked, or inside a
 * sandboxed frame, touching localStorage throws rather than returning null.
 * A visitor whose storage is blocked gets the default language and a switch
 * that still works for the rest of the visit — it simply will not be
 * remembered next time, which is the most that can be done about it.
 */

export const LANG_STORAGE_KEY = "lang";

export function rememberedLang(): Lang | null {
  try {
    const stored = localStorage.getItem(LANG_STORAGE_KEY);
    return isLang(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function rememberLang(lang: Lang): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    /* Nothing to do: this visit still works, the next one starts fresh. */
  }
}

/** Where "/" and every address without a language send someone. */
export function preferredLang(): Lang {
  return rememberedLang() ?? DEFAULT_LANG;
}
