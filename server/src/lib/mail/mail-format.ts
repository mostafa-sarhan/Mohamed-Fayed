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

/**
 * The one zone every date and time in these messages is written in.
 *
 * Named, not an offset: Egypt has observed summer time again since 2023, so
 * "+02:00" would be an hour out from late April to late October. The name is
 * resolved against the time zone database, which knows when the clocks move
 * and will keep knowing if the rule changes again.
 */
const ZONE = "Africa/Cairo";

/** What the stamp below calls that zone, in the language it is written in. */
const ZONE_NAME: Record<MailLang, string> = {
  ar: "بتوقيت القاهرة",
  en: "Cairo time",
};

/** "24 ديسمبر 2026" / "24 December 2026", in Cairo. */
export function longDate(when: Date, lang: MailLang): string {
  return new Intl.DateTimeFormat(LOCALES[lang], {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: ZONE,
  }).format(when);
}

/**
 * A timestamp the owner can check against their own memory.
 *
 * Cairo, and labelled as such. It used to be UTC, on the grounds that the
 * server cannot know where the owner is — but it can: the course is sold in
 * Egyptian pounds to a mostly Egyptian audience, and the person reading
 * these notices is the owner, in Cairo. A payment taken at half past one in
 * the morning was printed as the previous day at half past eleven, which is
 * exactly the kind of wrongness a notice that asks "was this you?" cannot
 * afford. The hour it is written in is now the hour they would say.
 */
export function stamp(when: Date, lang: MailLang): string {
  const text = new Intl.DateTimeFormat(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: ZONE,
  }).format(when);
  return `${text} ${ZONE_NAME[lang]}`;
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
