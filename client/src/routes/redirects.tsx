import { Navigate, useLocation, useParams } from "react-router-dom";
import { isLearner } from "../features/auth/destinations";
import { useAuth } from "../features/auth/useAuth";
import { useI18n } from "../i18n/useI18n";
import { isLang } from "../i18n/lang";
import { preferredLang } from "../i18n/storage";
import { pagePath, type PageKey, type RetiredKey, RETIRED_PAGES } from "./paths";

/**
 * Where "/" goes, and where an address in no language goes.
 *
 * The remembered language, or Arabic. The browser's own `Accept-Language` is
 * deliberately not consulted: a phone bought abroad and never changed says
 * English, and most of the people this course is for are reading Arabic on
 * exactly such a phone. One wrong guess that sticks is worse than a default
 * that is right most of the time and one button away the rest of it.
 */
export function HomeRedirect() {
  return <Navigate to={pagePath(preferredLang(), "home")} replace />;
}

/**
 * One of the old addresses, from before the site had languages in it.
 *
 * Emails already in people's inboxes point at "/reset-password?token=…" and
 * "/verify-email?token=…", and those links have to keep working for as long
 * as the tokens in them do — so the query string and the hash are carried
 * across exactly, and only the language is added in front.
 */
export function LegacyRedirect({ page }: { page: PageKey }) {
  const { search, hash } = useLocation();
  return <Navigate to={`${pagePath(preferredLang(), page)}${search}${hash}`} replace />;
}

/**
 * An address that is not a page, inside a language that is.
 *
 * It goes to that language's home page rather than to the remembered one: the
 * language in the address is a choice someone has already made, even if the
 * rest of what they typed is not a page.
 */
export function LangHomeRedirect() {
  const { lang } = useParams();
  return <Navigate to={pagePath(isLang(lang) ? lang : preferredLang(), "home")} replace />;
}

/**
 * One of the old addresses with no language in it, retired rather than moved.
 *
 * Same shape as `LegacyRedirect` and deliberately a separate component: that
 * one takes a `PageKey`, and the whole point of `RETIRED_PAGES` is that these
 * are not page keys. It hands over to the language-prefixed address, where
 * `RetiredPage` below can see the session and decide properly — up here,
 * outside `LanguageRoute`, there is no `AuthProvider` to ask.
 */
export function RetiredLegacyRedirect({ page }: { page: RetiredKey }) {
  const { search, hash } = useLocation();
  return <Navigate to={`/${preferredLang()}/${RETIRED_PAGES[page]}${search}${hash}`} replace />;
}

/**
 * An address that used to be the account page.
 *
 * A student who has the course goes into it; everybody else goes to the
 * course page, which is where the things that were on the account page now
 * are. Somebody not signed in goes there too rather than to a sign-in form:
 * the course page is readable without an account, and demanding one to show
 * a public page would be a worse answer than the one the old link gave.
 *
 * `replace`, so the dead address does not sit in the back button.
 */
export function RetiredPage() {
  const { lang } = useI18n();
  const { status, user } = useAuth();

  // Not "sign them out of the decision" — just "do not guess yet". The
  // session is read once when the app starts, so this is a frame or two.
  if (status === "loading") return null;

  return <Navigate to={pagePath(lang, isLearner(user) ? "learn" : "course")} replace />;
}
