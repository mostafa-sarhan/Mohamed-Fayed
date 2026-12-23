import { Navigate, Route, Routes } from "react-router-dom";
import { AdminLayout } from "../../components/layout/AdminLayout";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { AdminProvider } from "../../features/admin/AdminProvider";
import { DASHBOARD_HOME } from "../../features/admin/dashboard-nav";
import { RedirectIfAdmin } from "../../features/admin/RedirectIfAdmin";
import { RequireAdmin } from "../../features/admin/RequireAdmin";
import { VideoUploadsProvider } from "../../features/admin/VideoUploads";
import { AccountPage } from "./AccountPage";
import { AdminLoginPage } from "./AdminLoginPage";
import { AdminSetupPage } from "./AdminSetupPage";
import { CouponsPage } from "./CouponsPage";
import { CoursePage } from "./CoursePage";
import { HomePagePage } from "./HomePagePage";
import { LessonPage } from "./LessonPage";
import { OverviewPage } from "./OverviewPage";
import { PaymentsPage } from "./PaymentsPage";
import { SettingsPage } from "./SettingsPage";
import { StudentPage } from "./StudentPage";
import { StudentsPage } from "./StudentsPage";

/**
 * Everything under /admin, in one module.
 *
 * A nested `<Routes>` rather than more entries in the main router, and that is
 * the whole point: the router imports *this* file and nothing else from the
 * dashboard, so the bundler has one edge to cut and the admin pages leave in
 * a chunk of their own. A student never downloads the owner's sign-in.
 *
 * Two layouts, because there are two kinds of page here. `AdminLayout` is the
 * door: one column on an empty page, for setting up and signing in, where
 * there is no session and so nothing to put in a sidebar. `DashboardLayout`
 * is the room behind it, and every page of the dashboard is nested inside it
 * so that moving between sections swaps what is in its `<Outlet />` and
 * nothing else. The sidebar is not re-created, so it cannot flash.
 *
 * Setup sits outside `AdminProvider` deliberately: there is no session at
 * that point — there is not even a password yet — so asking the server who is
 * signed in would be a guaranteed 401 on every load of the page.
 */
export function AdminApp() {
  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route path="setup" element={<AdminSetupPage />} />
      </Route>

      <Route element={<AdminProvider />}>
        <Route element={<AdminLayout />}>
          <Route element={<RedirectIfAdmin />}>
            <Route path="login" element={<AdminLoginPage />} />
          </Route>
        </Route>

        {/* The guard is above the dashboard frame, not inside it: its
            "can't reach the server" screen belongs on the door, and drawing
            a sidebar around a session we are not sure exists would be
            furniture over an empty room. */}
        <Route element={<RequireAdmin />}>
          {/* Above the frame, so a video upload survives moving between
              pages. A 9 GB upload that stopped because the owner went to
              check a refund would be a bug with no visible cause. */}
          <Route element={<VideoUploadsProvider />}>
            <Route element={<DashboardLayout />}>
              <Route index element={<OverviewPage />} />

              {/* A list and the page of one of its rows. Nested, so the path
                  says what the page is part of, and so Students stays lit in
                  the sidebar while one student is open. */}
              <Route path="students">
                <Route index element={<StudentsPage />} />
                <Route path=":studentId" element={<StudentPage />} />
              </Route>

              <Route path="payments" element={<PaymentsPage />} />

              <Route path="course">
                <Route index element={<CoursePage />} />
                <Route path="lessons/:lessonId" element={<LessonPage />} />
              </Route>

              <Route path="coupons" element={<CouponsPage />} />
              <Route path="home-page" element={<HomePagePage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="account" element={<AccountPage />} />

              {/* A typo or a stale bookmark under /admin. Inside the guard, so
                  a signed-out visitor is sent to sign in rather than bounced
                  to a page they cannot see either. */}
              <Route
                path="*"
                element={<Navigate to={DASHBOARD_HOME} replace />}
              />
            </Route>
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}
