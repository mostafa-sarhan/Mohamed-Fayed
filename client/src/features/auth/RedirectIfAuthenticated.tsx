import { Navigate, Outlet, useLocation, useSearchParams } from "react-router-dom";
import { safeNextPath } from "../../lib/safe-next";
import { useAuth } from "./useAuth";

/**
 * Keeps signed-in people off the sign-in and sign-up pages.
 *
 * They go wherever `next` pointed, so following a protected link, signing in
 * in another tab, and coming back still lands on the page they wanted.
 */
export function RedirectIfAuthenticated() {
  const { status } = useAuth();
  const [params] = useSearchParams();
  const location = useLocation();

  if (status === "loading") {
    /**
     * Nothing, rather than a spinner.
     *
     * A placeholder here is replaced by content of a different height, and the
     * centred column jumps when it is — a measurable layout shift on the page
     * people arrive at from a link. The session is read once when the app
     * starts, not per navigation, so this blank moment lands inside the paint
     * the browser is doing anyway, with the top bar already up.
     */
    return null;
  }

  if (status === "authenticated") {
    const target = safeNextPath(params.get("next"));
    // Never bounce back to the page we are standing on.
    return <Navigate to={target === location.pathname ? "/" : target} replace />;
  }

  return <Outlet />;
}
