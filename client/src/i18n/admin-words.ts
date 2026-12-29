import { admin as ar } from "./ar/admin";
import { admin as en } from "./en/admin";
import type { Lang } from "./lang";
import type { AdminDict } from "./types";

/**
 * The dashboard's words, in both languages, kept out of the site's bundle.
 *
 * The site's own dictionaries are a few kilobytes and ship eagerly in both
 * languages, for the reason written in dictionaries.ts: the language switch
 * has to be instant. The dashboard's are not a few kilobytes. They are 90 KB
 * raw, 27 KB gzipped, and every visitor who has never seen the dashboard and
 * never will was downloading them on the home page — in both languages —
 * because `en/index.ts` and `ar/index.ts` listed `admin` alongside the rest.
 *
 * So this file holds them instead, and only the dashboard imports it, which
 * puts them in the AdminApp chunk where they belong. Both languages, because
 * the dashboard has its own language switch and the same instant-switch
 * argument applies once you are inside it.
 *
 * Reached through `i18n/useAdminI18n`, not directly.
 */
export const ADMIN_WORDS: Record<Lang, AdminDict> = { ar, en };
