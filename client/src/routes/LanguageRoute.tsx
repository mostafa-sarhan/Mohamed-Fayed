import { Outlet, useParams } from "react-router-dom";
import { AuthProvider } from "../features/auth/AuthProvider";
import { NotFoundPage } from "../pages/NotFoundPage";
import { LanguageProvider } from "../i18n/LanguageProvider";
import { isLang } from "../i18n/lang";
import { preferredLang } from "../i18n/storage";

/**
 * The language in the address, checked and handed down.
 *
 * The language is a route parameter rather than two branches of the route
 * table, and that is a deliberate choice rather than a shortcut. Switching
 * language changes only this parameter, so React keeps the component
 * underneath mounted instead of tearing it down and building the other
 * language's copy: a half-filled sign-up form keeps what was typed, an error
 * that is on screen stays on screen, and the only thing that changes is the
 * words. Two separate branches would make the switch a remount, and a remount
 * would empty the form someone was in the middle of.
 *
 * Anything that is not "ar" or "en" in that position is not a language, so
 * it is not a page either — "/fr/login" and "/blog" are both addresses that
 * do not exist. They are told so, in whichever language this visitor was
 * last reading, and at the address they typed: a redirect to the home page
 * loses the one piece of evidence about what went wrong.
 *
 * This component is also the route for every address with no language at
 * all, which is why the fallback below is a page and not a redirect. There
 * is no parameter to read in that case and nothing to be strict about: the
 * remembered language is the right answer, and it is the same answer "/" and
 * the old language-less addresses already get.
 */
export function LanguageRoute() {
  const { lang } = useParams();

  if (!isLang(lang)) {
    return (
      <LanguageProvider lang={preferredLang()}>
        <AuthProvider>
          <NotFoundPage />
        </AuthProvider>
      </LanguageProvider>
    );
  }

  /**
   * `AuthProvider` is in here rather than around the whole app, which is what
   * keeps `GET /auth/me` off the owner's pages: the dashboard has its own
   * session, its own cookies and its own provider, and the two never meet.
   */
  return (
    <LanguageProvider lang={lang}>
      <AuthProvider>
        <Outlet />
      </AuthProvider>
    </LanguageProvider>
  );
}
