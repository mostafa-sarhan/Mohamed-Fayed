import { Navigate, Outlet } from "react-router-dom";
import { useAdminSession } from "./useAdminSession";

/**
 * Keeps a signed-in owner off the sign-in page.
 *
 * `unreachable` falls through to the form rather than blocking: if we cannot
 * tell whether there is a session, the page that lets someone prove there is
 * one is the more useful of the two to show.
 */
export function RedirectIfAdmin() {
  const { status } = useAdminSession();

  if (status === "loading") return null;
  if (status === "authenticated") return <Navigate to="/admin" replace />;

  return <Outlet />;
}
