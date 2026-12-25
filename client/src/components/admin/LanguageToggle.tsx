import { useI18n } from "../../i18n/useAdminI18n";
import { otherLang } from "../../i18n/lang";

/**
 * The dashboard's language switch, beside the theme switch.
 *
 * A button rather than the site's link, and that difference is the whole of
 * it: the site keeps its language in the address, so switching there is going
 * somewhere, while dashboard addresses carry no language and must not start
 * — they are bookmarked, reloaded and pasted into support replies as they
 * are. So this changes state and `AdminDocument` remembers it.
 *
 * The label is the name of the language being offered, written in that
 * language: an Arabic dashboard offers "En", an English one offers "ع".
 */
export function LanguageToggle({ className = "" }: { className?: string }) {
  const { t, lang, setLang } = useI18n();
  const other = otherLang(lang);

  return (
    <button
      type="button"
      lang={other}
      aria-label={t.common.languageLabel[other]}
      onClick={() => {
        setLang(other);
      }}
      className={`inline-flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border-0 bg-transparent px-2.5 text-[16px] font-semibold text-ink transition-colors duration-200 hover:bg-chip nav:h-10 ${className}`}
    >
      {t.common.languageShort[other]}
    </button>
  );
}
