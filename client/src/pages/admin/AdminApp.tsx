import { Navigate, Route, Routes } from "react-router-dom";
import { AdminLayout } from "../../components/layout/AdminLayout";
import { AdminProvider } from "../../features/admin/AdminProvider";
import { RedirectIfAdmin } from "../../features/admin/RedirectIfAdmin";
import { RequireAdmin } from "../../features/admin/RequireAdmin";
import { AdminHomePage } from "./AdminHomePage";
import { AdminLoginPage } from "./AdminLoginPage";
import { AdminSetupPage } from "./AdminSetupPage";

/**
 * Everything under /admin, in one module.
 *
 * A nested `<Routes>` rather than more entries in the main router, and that is
 * the whole point: the router imports *this* file and nothing else from the
 * dashboard, so the bundler has one edge to cut and the admin pages leave in
 * a chunk of their own. A student never downloads the owner's sign-in.
 *
 * `AdminProvider` sits inside, over two of the three routes. Setup is
 * deliberately outside it: there is no session at that point — there is not
 * even a password yet — so asking the server who is signed in would be a
 * guaranteed 401 on every load of the page.
 */
export function AdminApp() {
  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route path="setup" element={<AdminSetupPage />} />

        <Route element={<AdminProvider />}>
          <Route element={<RedirectIfAdmin />}>
            <Route path="login" element={<AdminLoginPage />} />
          </Route>

          <Route element={<RequireAdmin />}>
            <Route index element={<AdminHomePage />} />
          </Route>
        </Route>

        {/* Anything else under /admin is a typo or a stale link, and the
            dashboard is the only useful place to land. */}
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  );
}
