import { localeOf, type Lang } from "./lang";

/**
 * The CLDR plural categories, as a dictionary writes them.
 *
 * English uses two of these and Arabic uses all six — one book, two books is
 * the whole of it in English, while Arabic has separate forms for one, two,
 * three to ten, eleven upwards, and zero. `other` is the only one that is
 * required, because it is the one every language has and the one every other
 * category falls back to.
 *
 * `{n}` in a form is replaced by the number, formatted for the language.
 * Several Arabic forms do not take the number at all — "كتاب واحد" says
 * "one" in the word itself — which is exactly why this is a set of whole
 * phrases rather than a number glued to a noun.
 */
export type PluralForms = {
  zero?: string;
  one?: string;
  two?: string;
  few?: string;
  many?: string;
  other: string;
};

/**
 * Builds the counter one language's dictionary uses.
 *
 * Each dictionary file makes its own at the top, for its own language, so a
 * phrase in it is still a plain function of a number and the component
 * calling it needs to know nothing about plural rules. Both locales ask for
 * Western digits — see `localeOf` — so "11 دروس" is what Arabic gets, not
 * "١١ دروس".
 */
export function counterFor(lang: Lang): (count: number, forms: PluralForms) => string {
  const locale = localeOf(lang);
  const rules = new Intl.PluralRules(locale);
  const numbers = new Intl.NumberFormat(locale);

  return (count, forms) => {
    const form = forms[rules.select(count)] ?? forms.other;
    return form.replaceAll("{n}", numbers.format(count));
  };
}
