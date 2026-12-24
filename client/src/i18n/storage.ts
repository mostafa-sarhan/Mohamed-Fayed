import { ADMIN_DEFAULT_LANG, DEFAULT_LANG, isLang, type Lang } from "./lang";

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

/**
 * The dashboard remembers its own language, under its own key.
 *
 * Not the site's. One person uses both, and they are two different readings:
 * the owner may keep the dashboard in Arabic while opening the English site
 * to check how a page looks to an English visitor, and a switch in one that
 * silently moved the other would make that impossible. The site's language
 * is in its address and the dashboard's is not, so there is nowhere else for
 * this one to live.
 */
export const ADMIN_LANG_STORAGE_KEY = "admin-lang";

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

/** The language this browser was last reading the dashboard in. */
export function rememberedAdminLang(): Lang | null {
  try {
    const stored = localStorage.getItem(ADMIN_LANG_STORAGE_KEY);
    return isLang(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function rememberAdminLang(lang: Lang): void {
  try {
    localStorage.setItem(ADMIN_LANG_STORAGE_KEY, lang);
  } catch {
    /* Nothing to do: this visit still works, the next one starts fresh. */
  }
}

/** What the dashboard opens in: the remembered choice, or Arabic. */
export function preferredAdminLang(): Lang {
  return rememberedAdminLang() ?? ADMIN_DEFAULT_LANG;
}
