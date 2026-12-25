import { Navigate, Outlet, useLocation } from "react-router-dom";
import { AUTH_HEADING_SMALL, AUTH_SUBHEADING } from "../../components/auth/auth-text";
import { SubmitButton } from "../../components/auth/SubmitButton";
import { AdminLayout } from "../../components/layout/AdminLayout";
import { useI18n } from "../../i18n/useAdminI18n";
import { useAdminSession } from "./useAdminSession";

/**
 * Guards the pages behind the owner's sign-in.
 *
 * A convenience, not a security boundary: `requireAdmin` on the server checks
 * every one of these calls itself, and answers a signed-in student with 404
 * rather than 401. The worst a bypass here achieves is an empty page.
 *
 * Where they were heading travels in the history entry rather than in the
 * address, unlike the students' `?next=`. Nothing here is worth putting in a
 * URL that gets copied into a message, and the sign-in page is the only thing
 * that reads it. `safeNextPath` decides what is worth honouring.
 */
export function RequireAdmin() {
  const { status, reload } = useAdminSession();
  const location = useLocation();
  const { t } = useI18n();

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
      <AdminLayout>
        <h1 className={AUTH_HEADING_SMALL}>{t.admin.door.unreachable.heading}</h1>
        <p className={AUTH_SUBHEADING}>{t.admin.door.unreachable.body}</p>

        <div className="mt-7">
          <SubmitButton type="button" pending={false} pendingLabel="" onClick={() => void reload()}>
            {t.admin.common.tryAgain}
          </SubmitButton>
        </div>
      </AdminLayout>
    );
  }

  if (status === "anonymous") {
    return (
      <Navigate to="/admin/login" replace state={{ next: location.pathname + location.search }} />
    );
  }

  return <Outlet />;
}
