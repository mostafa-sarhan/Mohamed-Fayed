import { Navigate, useLocation, useParams } from "react-router-dom";
import { isLang } from "../i18n/lang";
import { preferredLang } from "../i18n/storage";
import { pagePath, type PageKey } from "./paths";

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
