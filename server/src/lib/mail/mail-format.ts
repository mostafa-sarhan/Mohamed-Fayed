import type { MailLang } from "./mail-language.js";

/**
 * Turning values into the strings a message prints.
 *
 * Here rather than at the call sites so that the receipt in the student's
 * copy and the one in the owner's say the same amount the same way, and so
 * that a template is handed a number and a date rather than somebody else's
 * idea of how to write them.
 */

const PIASTRES_PER_POUND = 100;

/**
 * Latin digits in both languages.
 *
 * Egypt's default numbering for `ar` is Arabic-Indic (٤٠٠٠) and the design
 * uses Western digits everywhere — in the pages, in the dashboard and in
 * these messages. `-u-nu-latn` is what asks for them; without it the amount
 * in an Arabic receipt would not match the one on the page it came from.
 */
const LOCALES: Record<MailLang, string> = { ar: "ar-EG-u-nu-latn", en: "en-GB" };

/** "4,000 جنيه" / "EGP 4,000". The currency leads in English and trails in Arabic. */
export function money(cents: number, lang: MailLang): string {
  const pounds = new Intl.NumberFormat(LOCALES[lang]).format(
    Math.round(cents) / PIASTRES_PER_POUND,
  );
  return lang === "ar" ? `${pounds} جنيه` : `EGP ${pounds}`;
}

/** "24 ديسمبر 2026" / "24 December 2026". */
export function longDate(when: Date, lang: MailLang): string {
  return new Intl.DateTimeFormat(LOCALES[lang], {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(when);
}

/**
 * A timestamp the owner can check against their own memory.
 *
 * UTC, and labelled as such. The server does not know what time zone the
 * owner is in — nothing in the environment says, and guessing from the
 * browser would mean trusting the very request this email exists to
 * question. A time that is unambiguous and occasionally needs mental
 * arithmetic beats one that is friendly and might be wrong by hours.
 */
export function stamp(when: Date, lang: MailLang): string {
  const text = new Intl.DateTimeFormat(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(when);
  return `${text} UTC`;
}

/** How the money arrived. Not the database's enum: a message shows two of them. */
export type PaidBy = "card" | "instapay";

const METHOD: Record<MailLang, Record<PaidBy, string>> = {
  ar: { card: "كارت", instapay: "إنستاباي" },
  en: { card: "Card", instapay: "InstaPay" },
};

export function methodName(method: PaidBy, lang: MailLang): string {
  return METHOD[lang][method];
}

/** "1052". Its own function so an order number is never formatted as a quantity. */
export function orderNumber(value: number): string {
  return String(value);
}
