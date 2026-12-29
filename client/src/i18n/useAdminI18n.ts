import { useContext, useMemo } from "react";
import { ADMIN_WORDS } from "./admin-words";
import { LanguageContext, type LanguageValue } from "./LanguageContext";
import type { AdminDictionary } from "./types";

/** What the dashboard reads: the site's dictionary with `admin` on it. */
export type AdminLanguageValue = Omit<LanguageValue, "t"> & {
  t: AdminDictionary;
};

/**
 * The dashboard's `useI18n`.
 *
 * Same name and same shape as the site's, so the 272 call sites that read
 * `t.admin.something` did not have to change — only the path they import it
 * from. The difference is where the words come from: `admin-words`, which
 * the site never imports, so they travel in the dashboard's chunk.
 *
 * Importing the site's `useI18n` inside the dashboard is a typecheck error
 * now rather than a silent blank, because `Dictionary` no longer carries
 * `admin`.
 */
export function useI18n(): AdminLanguageValue {
  const value = useContext(LanguageContext);
  const { lang, t } = value;
  const t2 = useMemo(() => ({ ...t, admin: ADMIN_WORDS[lang] }), [t, lang]);
  return { ...value, t: t2 };
}
