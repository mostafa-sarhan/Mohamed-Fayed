import { Navigate, Outlet } from "react-router-dom";
import { AUTH_HEADING_SMALL, AUTH_SUBHEADING } from "../../components/auth/auth-text";
import { SubmitButton } from "../../components/auth/SubmitButton";
import { useAdminSession } from "./useAdminSession";

/**
 * Guards the pages behind the owner's sign-in.
 *
 * A convenience, not a security boundary: `requireAdmin` on the server checks
 * every one of these calls itself, and answers a signed-in student with 404
 * rather than 401. The worst a bypass here achieves is an empty page.
 *
 * No `?next=`, unlike the students' guard. There is one page behind this door
 * at the moment, and remembering where someone was heading is worth doing
 * when there is somewhere to remember.
 */
export function RequireAdmin() {
  const { status, reload } = useAdminSession();

  if (status === "loading") {
    /**
     * Nothing, rather than a spinner. The session is read once when the admin
     * bundle starts, not per navigation, so this blank moment lands inside
     * the paint the browser is doing anyway, with the top bar already up — and
     * a placeholder of a different height to what replaces it is a visible
     * jump on the page people arrive at from a link.
     */
    return null;
  }

  if (status === "unreachable") {
    return (
      <>
        <h1 className={AUTH_HEADING_SMALL}>Can&rsquo;t reach the server</h1>
        <p className={AUTH_SUBHEADING}>
          Check your connection and try again. You haven&rsquo;t been signed out.
        </p>

        <div className="mt-7">
          <SubmitButton type="button" pending={false} pendingLabel="" onClick={() => void reload()}>
            Try again
          </SubmitButton>
        </div>
      </>
    );
  }

  if (status === "anonymous") return <Navigate to="/admin/login" replace />;

  return <Outlet />;
}
