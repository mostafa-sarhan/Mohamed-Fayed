import { forwardRef } from "react";
import { Link } from "react-router-dom";
import { useTheme } from "../../features/theme/useTheme";
import { useI18n } from "../../i18n/useI18n";
import { useLinks } from "../../routes/use-links";
import { GlobeIcon, MoonIcon, SignOutIcon } from "./nav-icons";

const ROW =
  "flex min-h-11 w-full items-center gap-3 rounded-[10px] border-0 bg-transparent px-3 text-start text-[15px] font-medium transition-colors duration-200 hover:bg-chip";

/**
 * What the account button opens: who is signed in, and the few things they
 * can do from the chrome.
 *
 * The account is named by its email address and by nothing else — no name, no
 * initials, no avatar built from either. That is what the design asks for and
 * also the least that has to be on a screen someone may be reading in a café.
 *
 * Four rows and no more: the address, the language, the look, and the way
 * out. There is no "My details" any more because there is no account page
 * any more — everything that was on it now lives where it is used, which is
 * the only reason a menu this short can replace a whole page.
 *
 * "Payments" is in the design files and is deliberately not here: that page
 * does not exist yet, and an entry that leads nowhere is worse than one that
 * is missing, because it has to be tried before it can be ruled out.
 *
 * It is also the menu on the course pages, where it stands in place of the
 * link to the account. One menu, so the few things a student can do from the
 * chrome are the same few wherever they are reading.
 */
export const AccountMenu = forwardRef<
  HTMLDivElement,
  {
    id: string;
    email: string;
    onSignOut: () => void;
    onChoose: () => void;
    /**
     * How far below the top of the positioned parent the panel hangs.
     *
     * A prop because the two bars it opens under are different heights — the
     * site's is 80px, the course's 68px — and a panel that floats a gap away
     * from the button that opened it reads as belonging to something else.
     */
    top?: string;
  }
>(function AccountMenu({ id, email, onSignOut, onChoose, top = "72px" }, ref) {
  const { t } = useI18n();
  const { other, switchTo } = useLinks();
  const { theme, toggleTheme } = useTheme();
  const dark = theme === "dark";

  return (
    <div
      id={id}
      ref={ref}
      style={{ top }}
      className="absolute z-20 w-[304px] rounded-2xl border border-line bg-surface p-2 shadow-[0_24px_48px_-20px_var(--shadow)] ltr:right-0 rtl:left-0"
    >
      <div className="mb-2 border-b border-line px-3 pb-3 pt-2.5">
        <small className="block text-[13px] text-muted">{t.nav.account.signedInAs}</small>
        <bdi dir="ltr" title={email} className="mt-0.5 block truncate text-[15px] font-medium">
          {email}
        </bdi>
      </div>

      <Link to={switchTo(other)} onClick={onChoose} className={ROW}>
        <GlobeIcon />
        <span className="flex-1">{t.common.languageRowLabel}</span>
        <b lang={other} className="text-[14px] font-semibold text-muted">
          {t.common.languageLabel[other]}
        </b>
      </Link>

      <button type="button" role="switch" aria-checked={dark} onClick={toggleTheme} className={ROW}>
        <MoonIcon size={18} />
        <span className="flex-1">{t.common.darkTheme}</span>
        <i
          aria-hidden="true"
          className={`relative h-6 w-10 flex-none rounded-full transition-colors duration-200 ${
            dark ? "bg-accent" : "bg-field"
          }`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface transition-transform duration-200 ltr:left-0.5 rtl:right-0.5 ${
              dark ? "ltr:translate-x-4 rtl:-translate-x-4" : ""
            }`}
          />
        </i>
      </button>

      <hr className="my-2 border-0 border-t border-line" />

      <button type="button" onClick={onSignOut} className={`${ROW} text-danger`}>
        <SignOutIcon />
        <span>{t.nav.account.signOut}</span>
      </button>
    </div>
  );
});
