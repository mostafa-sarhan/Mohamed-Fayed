import type { Request } from "express";

/**
 * Which language a message is written in.
 *
 * The site is published in two and the student chose one before they filled
 * in the form, so the email that follows should be in that one. Nothing in
 * the database says which — an account is an address and a password, and
 * adding a column for this would be a migration, a dashboard field and a
 * question at sign-up, for something the browser already knows.
 *
 * So the client says, in a header, on the two requests that lead to an
 * email. The header is advisory: it changes the words in a message and
 * nothing else. It is not trusted with anything, it cannot select a template
 * that is not one of these two, and an absent or unrecognised value is
 * Arabic — the language of the course, and the right answer for anybody
 * whose client did not send one.
 */

export const MAIL_LANGS = ["ar", "en"] as const;

export type MailLang = (typeof MAIL_LANGS)[number];

/** Arabic. Matches the client's own DEFAULT_LANG; see client/src/i18n/lang.ts. */
export const DEFAULT_MAIL_LANG: MailLang = "ar";

/**
 * The header the client sends.
 *
 * Its own header rather than `Accept-Language`, deliberately: that one is
 * the browser's opinion, set by the operating system and carrying quality
 * values, and it is wrong for exactly the reader this course is for — a
 * phone bought abroad says English while its owner is reading Arabic. This
 * header carries the choice the visitor actually made on the site, which is
 * the only one worth acting on.
 *
 * Not on the CORS allow-list by hand: the `cors` middleware reflects the
 * headers a preflight asks for, so this one is already permitted.
 */
export const MAIL_LANG_HEADER = "X-Site-Language";

export function isMailLang(value: unknown): value is MailLang {
  return value === "ar" || value === "en";
}

/**
 * Reads the header off a request, and falls back to Arabic.
 *
 * Trimmed and lowercased first, because "AR" and " en " are the same choice
 * typed differently and refusing them would silently send the wrong
 * language. Express gives the first value when a header is repeated, which
 * is the behaviour wanted here: one language, not a negotiation.
 */
export function mailLangFrom(req: Request): MailLang {
  const raw = req.get(MAIL_LANG_HEADER);
  const value = (raw ?? "").trim().toLowerCase();
  return isMailLang(value) ? value : DEFAULT_MAIL_LANG;
}
