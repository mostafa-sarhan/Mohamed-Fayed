import { createBrowserRouter, Navigate, type RouteObject } from "react-router-dom";
import { SiteLayout } from "./components/layout/SiteLayout";
import { ComingSoon } from "./pages/ComingSoon";
import { DesignPage } from "./pages/DesignPage";
import { HomePage } from "./pages/HomePage";

/** VITE_COMING_SOON=true puts the holding page on every path. */
export const COMING_SOON = import.meta.env.VITE_COMING_SOON === "true";

// The style guide is a development tool: import.meta.env.DEV folds to false in a
// production build, so the route and the page are dropped from the bundle.
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [{ path: "/design", element: <DesignPage /> }]
  : [];

const siteRoutes: RouteObject[] = [
  {
    path: "/",
    element: <SiteLayout />,
    children: [{ index: true, element: <HomePage /> }],
  },
  ...devRoutes,
  { path: "*", element: <Navigate to="/" replace /> },
];

const comingSoonRoutes: RouteObject[] = [{ path: "*", element: <ComingSoon /> }];

export const router = createBrowserRouter(COMING_SOON ? comingSoonRoutes : siteRoutes);
