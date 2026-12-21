import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./useAuth";

/**
 * Guards the pages that need a session.
 *
 * This is a convenience, not a security boundary: every protected endpoint
 * checks the session itself, so the worst a bypass here achieves is an empty
 * page. Anonymous visitors are sent to sign in with where they were heading in
 * tow, so they land back on it afterwards.
 */
export function RequireAuth() {
  const { status } = useAuth();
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

  if (status === "anonymous") {
    const next = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }

  return <Outlet />;
}
