import { Navigate, Outlet, useLocation, useSearchParams } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { PAGES, pagePath } from "../../routes/paths";
import { afterSignIn } from "./destinations";
import { useAuth } from "./useAuth";

/**
 * Keeps signed-in people off the sign-in and sign-up pages.
 *
 * It has to send them exactly where those pages would have. The moment an
 * account is signed in this guard renders, at the same time as the page's own
 * `navigate`, and whichever lands second wins: with a rule of its own it sent
 * new students to the home page instead of the page asking them to confirm.
 */
export function RedirectIfAuthenticated() {
  const { status, user } = useAuth();
  const { lang } = useI18n();
  const [params] = useSearchParams();
  const location = useLocation();

  // Nothing, rather than a spinner that is then replaced by a form of a
  // different height. The session is read once, when the app starts.
  if (status === "loading") return null;

  if (status === "authenticated" && user !== null) {
    // The device screen carries `next` in its state, not in its address.
    const carried = (location.state as { next?: string | null } | null)?.next;
    const next = params.get("next") ?? carried ?? null;

    if (location.pathname.endsWith(`/${PAGES.register}`) && !user.emailVerified) {
      return <Navigate to={pagePath(lang, "confirmEmail")} replace state={{ next }} />;
    }

    const target = afterSignIn({ user, lang, next });
    // Never bounce back to the page we are standing on.
    const same = target.split(/[?#]/u)[0] === location.pathname;
    return <Navigate to={same ? pagePath(lang, "home") : target} replace />;
  }

  return <Outlet />;
}
