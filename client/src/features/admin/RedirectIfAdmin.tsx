import { Navigate, Outlet, useLocation } from "react-router-dom";
import { safeNextPath } from "./next-path";
import { useAdminSession } from "./useAdminSession";

/**
 * Keeps a signed-in owner off the sign-in page, and puts them back where they
 * were going.
 *
 * `unreachable` falls through to the form rather than blocking: if we cannot
 * tell whether there is a session, the page that lets someone prove there is
 * one is the more useful of the two to show.
 */
export function RedirectIfAdmin() {
  const { status } = useAdminSession();
  const location = useLocation();

  if (status === "loading") return null;

  if (status === "authenticated") {
    const state = location.state as { next?: unknown } | null;
    return <Navigate to={safeNextPath(state?.next)} replace />;
  }

  return <Outlet />;
}
