import { isLang, type Lang } from "../i18n/lang";

/**
 * Telling the server which language to write an email in.
 *
 * Three requests on this site end with a message in somebody's inbox:
 * signing up, asking for that confirmation again, and forgetting a password.
 * Nothing the server already has says which of the two languages the person
 * was reading — an account is an address and a password, and the database
 * does not carry a language — so the browser says, in one header, on exactly
 * those three.
 *
 * Read off `<html lang>` rather than passed down from a component. That
 * attribute is the language of the page the person is looking at: the inline
 * script in index.html sets it from the address before first paint, and
 * LanguageProvider keeps it in step on every navigation. Taking it from
 * there means the header always matches what was on screen when the button
 * was pressed, and that no form, no page and no API function has to carry a
 * language through to a request that only uses it for this.
 *
 * It is advisory. The server treats it as a preference, accepts `ar` or `en`
 * and nothing else, and falls back to Arabic — see server
 * src/lib/mail/mail-language.ts.
 */

/** Must match MAIL_LANG_HEADER on the server. */
export const MAIL_LANG_HEADER = "X-Site-Language";

/** The paths that lead to an email, and the only ones that get the header. */
export const MAIL_LANG_PATHS = [
  "/auth/register",
  "/auth/resend-verification",
  "/auth/change-email",
  "/auth/forgot-password",
] as const;

export function leadsToEmail(path: string): boolean {
  return MAIL_LANG_PATHS.some((p) => path === p || path.startsWith(`${p}?`));
}

/**
 * The language of the page as it stands.
 *
 * Falls back to nothing rather than guessing: in a test that renders a
 * component without the provider, and in the dashboard, `<html lang>` may be
 * neither of ours. An absent header is already Arabic on the server, which
 * is the same answer a guess would reach by a longer road.
 */
export function currentPageLang(): Lang | null {
  const value = document.documentElement.lang;
  return isLang(value) ? value : null;
}

/** The header for this request, or nothing at all. */
export function mailLangHeader(path: string): Record<string, string> {
  if (!leadsToEmail(path)) return {};
  const lang = currentPageLang();
  return lang === null ? {} : { [MAIL_LANG_HEADER]: lang };
}
