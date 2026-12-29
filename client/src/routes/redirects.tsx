import { Navigate, useLocation } from "react-router-dom";
import { isLearner } from "../features/auth/destinations";
import { useAuth } from "../features/auth/useAuth";
import { useI18n } from "../i18n/useI18n";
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

/*
 * There was a third one here: an address that was not a page, inside a
 * language that was, went quietly to that language's home page.
 *
 * It is gone, and that is the point of this stage. Sending somebody to the
 * home page is the site saying nothing happened, when what happened is that
 * the link they followed is broken — and it takes the address with it, so
 * they cannot see the typo, cannot fix it, and cannot tell anybody what they
 * tried. An unknown address now shows the not-found page at the address as
 * typed; see routes/SitePages.tsx.
 */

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
 * An address that used to be the account page, or the course page.
 *
 * A student who has the course goes into it; everybody else goes to the join
 * page. Somebody not signed in goes there too rather than to a sign-in form:
 * the join page is readable without an account.
 *
 * The course page had two halves, and a link to it says which one it meant.
 * `#lessons`, `#free` and `?lesson=` were about what is inside the course, and
 * that is the content page now, for a student as well.
 *
 * `replace`, so the dead address does not sit in the back button.
 */
export function RetiredPage({ page }: { page: RetiredKey }) {
  const { lang } = useI18n();
  const { status, user } = useAuth();
  const { search, hash } = useLocation();

  if (
    page === "course" &&
    (hash === "#lessons" || hash === "#free" || new URLSearchParams(search).has("lesson"))
  ) {
    return <Navigate to={pagePath(lang, "content")} replace />;
  }

  // Not "sign them out of the decision" — just "do not guess yet". The
  // session is read once when the app starts, so this is a frame or two.
  if (status === "loading") return null;

  return <Navigate to={pagePath(lang, isLearner(user) ? "learn" : "join")} replace />;
}
