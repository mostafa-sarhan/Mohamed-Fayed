import { createBrowserRouter, Navigate, type RouteObject } from "react-router-dom";
import { SiteLayout } from "./components/layout/SiteLayout";
import { COMING_SOON, IS_DEV } from "./config/env";
import { ComingSoon } from "./pages/ComingSoon";
import { HomePage } from "./pages/HomePage";

// A way to look at the holding page without touching .env. IS_DEV folds to
// false in a production build, so this route does not exist there.
const previewRoutes: RouteObject[] = IS_DEV
  ? [{ path: "/coming-soon", element: <ComingSoon /> }]
  : [];

export const router = createBrowserRouter(
  COMING_SOON
    ? [{ path: "*", element: <ComingSoon /> }]
    : [
        {
          path: "/",
          element: <SiteLayout />,
          children: [{ index: true, element: <HomePage /> }],
        },
        ...previewRoutes,
        { path: "*", element: <Navigate to="/" replace /> },
      ],
);
