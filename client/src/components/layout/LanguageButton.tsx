import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { useLinks } from "../../routes/use-links";

/**
 * The language switch.
 *
 * It is a link, not a button, and that is the whole design: the other
 * language is a real address, so it can be opened in a new tab, copied,
 * bookmarked and found in history — and the switch keeps the page, its query
 * and its hash, changing only the first segment. Going there is what
 * remembers the choice, in LanguageProvider, so there is no state here at
 * all.
 *
 * The label is the name of the language being offered, written in that
 * language: an Arabic page offers "En", an English one offers "ع".
 */
export function LanguageButton({ className = "" }: { className?: string }) {
  const { t } = useI18n();
  const { other, switchTo } = useLinks();

  return (
    <Link
      to={switchTo(other)}
      lang={other}
      aria-label={t.common.languageLabel[other]}
      className={`inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-[10px] px-2.5 text-[16px] font-semibold text-ink transition-colors duration-200 hover:bg-chip ${className}`}
    >
      {t.common.languageShort[other]}
    </Link>
  );
}
