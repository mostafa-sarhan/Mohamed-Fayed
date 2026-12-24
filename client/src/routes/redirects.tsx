import { Navigate, useLocation } from "react-router-dom";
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
