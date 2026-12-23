import { Link, Outlet } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { useLinks } from "../../routes/use-links";
import { ConfirmEmailBar } from "../auth/ConfirmEmailBar";
import { BackArrow } from "../auth/BackArrow";
import { LanguageButton } from "./LanguageButton";
import { ThemeToggle } from "./ThemeToggle";

/**
 * The frame for signing in and out: brand, a way back to the site, and the
 * language and theme switches. No navbar and no footer — there is one thing
 * to do on these pages, and the site chrome is a page full of ways to not do
 * it. The language switch is the exception, because being on the wrong-
 * language sign-in form is exactly when you need it.
 *
 * Full height with the form centred on desktop and top-aligned on phones,
 * where centring would push it under the fold once the keyboard opens.
 */
export function AuthLayout() {
  const { t } = useI18n();
  const { to } = useLinks();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-[68px] flex-none items-center justify-between px-5 nav:h-[76px] nav:px-[72px]">
        <Link
          to={to("home")}
          className="flex items-center gap-2.5 text-[18px] font-semibold tracking-[-0.025em] rtl:tracking-normal"
        >
          {t.common.brand}
        </Link>

        <div className="flex items-center gap-2">
          <Link
            to={to("home")}
            className="hidden items-center gap-1.5 text-[14px] font-medium text-muted transition-colors duration-200 hover:text-ink nav:inline-flex"
          >
            <BackArrow />
            {t.auth.backToSite}
          </Link>
          <LanguageButton />
          <ThemeToggle label={t.common.darkTheme} />
        </div>
      </header>

      {/* Same place as on the public pages: under the top bar, full width.
          It draws nothing for a signed-out visitor, which is most of the
          pages in here — the account page is the one it is for. */}
      <ConfirmEmailBar />

      <main className="grid flex-1 place-items-start justify-items-center px-5 pb-8 pt-6 nav:place-items-center nav:pb-[72px]">
        <div className="w-full max-w-[400px]">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
