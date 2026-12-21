import { createBrowserRouter, Navigate, type RouteObject } from "react-router-dom";
import { AuthLayout } from "./components/layout/AuthLayout";
import { SiteLayout } from "./components/layout/SiteLayout";
import { COMING_SOON, IS_DEV } from "./config/env";
import { RedirectIfAuthenticated } from "./features/auth/RedirectIfAuthenticated";
import { RequireAuth } from "./features/auth/RequireAuth";
import { AccountPage } from "./pages/AccountPage";
import { DeviceLimitPage } from "./pages/DeviceLimitPage";
import { ComingSoon } from "./pages/ComingSoon";
import { HomePage } from "./pages/HomePage";
import { SignInPage } from "./pages/SignInPage";
import { SignUpPage } from "./pages/SignUpPage";

// A way to look at the holding page without touching .env. IS_DEV folds to
// false in a production build, so this route does not exist there.
const previewRoutes: RouteObject[] = IS_DEV
  ? [{ path: "/coming-soon", element: <ComingSoon /> }]
  : [];

/**
 * Signing in and out, under their own bare layout.
 *
 * The guards sit between the layout and the pages so their spinner appears
 * where the form would, instead of the chrome flashing in after it.
 */
const authRoutes: RouteObject[] = [
  {
    element: <AuthLayout />,
    children: [
      {
        element: <RedirectIfAuthenticated />,
        children: [
          { path: "/login", element: <SignInPage /> },
          { path: "/register", element: <SignUpPage /> },
          // Not signed in — that is the whole problem — so it belongs with
          // the pages for people who are not.
          { path: "/devices", element: <DeviceLimitPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [{ path: "/account", element: <AccountPage /> }],
      },
    ],
  },
];

export const router = createBrowserRouter(
  COMING_SOON
    ? [{ path: "*", element: <ComingSoon /> }]
    : [
        {
          path: "/",
          element: <SiteLayout />,
          children: [{ index: true, element: <HomePage /> }],
        },
        ...authRoutes,
        ...previewRoutes,
        { path: "*", element: <Navigate to="/" replace /> },
      ],
);
