import { Link, Outlet } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { useLinks } from "../../routes/use-links";
import { ConfirmEmailBar } from "../auth/ConfirmEmailBar";
import { SpamNotice } from "../auth/SpamNotice";
import { AuthPanel } from "./AuthPanel";
import { LanguageButton } from "./LanguageButton";
import { SiteThemeToggle } from "./SiteThemeToggle";

/**
 * The frame for signing in, signing up and everything around it: the form on
 * one side, the film on the other.
 *
 * No navbar and no footer. There is one thing to do on these pages, and the
 * site chrome is a page full of ways to not do it. The language and theme
 * switches stay, because being on the wrong-language sign-in form is exactly
 * when you need the first, and because the second belongs wherever somebody
 * is reading.
 *
 * Below 900px the two columns become one and the film is a band across the
 * top — the design's own arrangement, and the right one: the form has to be
 * the first thing a thumb reaches, and a full-height film above it would push
 * it off the screen.
 *
 * The form column scrolls and the film does not. On a wide screen the film is
 * sticky and full height, so moving down a long form leaves the picture where
 * it is rather than dragging a video through the viewport.
 */
export function AuthLayout() {
  const { t } = useI18n();
  const { to } = useLinks();

  return (
    <div className="grid min-h-dvh grid-cols-1 nav:grid-cols-[minmax(0,1fr)_minmax(0,46vw)]">
      <div className="flex min-w-0 flex-col px-4 pb-8 nav:px-[clamp(16px,5vw,88px)] nav:pb-10">
        <header className="flex h-[62px] flex-none items-center justify-between nav:h-[84px]">
          <Link
            to={to("home")}
            className="text-[20px] font-semibold tracking-[-0.025em] nav:text-[23px] rtl:tracking-normal"
          >
            {t.common.brand}
          </Link>

          <div className="flex items-center gap-1">
            <LanguageButton />
            {/* The site's own switch, not the dashboard's sliding pill: these
                pages belong to the public site now, and the design's header
                draws one icon button beside the language. The dashboard keeps
                the pill, unchanged. */}
            <SiteThemeToggle />
          </div>
        </header>

        {/* Same place as on the public pages: under the top bar, full width.
            It draws nothing for a signed-out visitor, which is most of the
            pages in here — the account page is the one it is for. */}
        <ConfirmEmailBar />
        <SpamNotice />

        <main className="flex w-full flex-1 flex-col justify-start pt-1 nav:justify-center nav:pt-0">
          <div className="mx-auto w-full max-w-[560px] py-5">
            <Outlet />
          </div>
        </main>
      </div>

      <AuthPanel />
    </div>
  );
}
