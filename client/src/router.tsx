import { lazy, Suspense } from "react";
import { createBrowserRouter, type RouteObject } from "react-router-dom";
import { COMING_SOON } from "./config/env";
import { AdminDocument } from "./routes/AdminDocument";
import { LanguageRoute } from "./routes/LanguageRoute";
import { PAGES, PAGE_KEYS, RETIRED_KEYS, RETIRED_PAGES } from "./routes/paths";
import { SiteHome, SitePages } from "./routes/SitePages";
import { HomeRedirect, LegacyRedirect, RetiredLegacyRedirect } from "./routes/redirects";

/**
 * The owner's pages, fetched only by someone who goes looking for them.
 *
 * One import, one chunk. Students are the overwhelming majority of visitors
 * and none of them has any use for the dashboard's sign-in, its QR rendering
 * or its recovery-code screen, so none of it is in the bundle they wait for.
 * It sits outside the language route as well: the dashboard is English only
 * and has no business carrying either dictionary.
 */
const AdminApp = lazy(() =>
  import("./pages/admin/AdminApp").then((module) => ({ default: module.AdminApp })),
);

/**
 * The language in the address, and underneath it every page in that language.
 *
 * The language is a route parameter rather than two branches of the route
 * table, and that is deliberate: switching language changes only this
 * parameter, so React keeps the page underneath mounted instead of tearing it
 * down and building the other language's copy. A half-filled form keeps what
 * was typed and an error on screen stays on screen; two branches would make
 * the switch a remount and empty the form someone was in the middle of.
 *
 * Its one child is a splat, and the pages are routed inside it. See
 * ./SitePages for why — in short, a static child here would outrank the
 * dashboard's own splat and swallow /admin/login.
 */
const languageRoute: RouteObject = {
  path: "/:lang",
  element: <LanguageRoute />,
  children: [
    // Two children for one table: a splat does not match the empty remainder
    // left by "/ar" itself, so the language's own address needs the index.
    // Neither is a static segment, so neither can outrank the dashboard.
    //
    // They render different components for one reason: a nested route table
    // inside an index route makes React Router warn, because an index route's
    // path has no trailing "*" and it cannot see that the sibling splat below
    // is what catches the deeper addresses. `SiteHome` is the one page that
    // address can be, drawn without a table. See routes/SitePages.tsx.
    { index: true, element: <SiteHome open={!COMING_SOON} /> },
    { path: "*", element: <SitePages open={!COMING_SOON} /> },
  ],
};

/**
 * The old addresses, which have no language in them.
 *
 * Generated from the same list as everything else, so an address cannot be
 * routed in both languages and forgotten here. Each one keeps its query
 * string and its hash on the way through — the reset and confirmation links
 * already sitting in people's inboxes are nothing but a token in a query
 * string, and dropping it would turn every one of them into a dead link.
 *
 * They are static paths, so they outrank "/:lang/*" in the router's own
 * ranking and "/login" is never mistaken for a language called "login".
 */
const legacyRoutes: RouteObject[] = [
  ...PAGE_KEYS.filter((key) => PAGES[key] !== "").map((key) => ({
    path: `/${PAGES[key]}`,
    element: <LegacyRedirect page={key} />,
  })),

  /*
   * And the addresses that are no longer pages at all.
   *
   * "/account" is in emails already sent. It goes to the language-prefixed
   * version of itself, which is routed inside the language and can therefore
   * see whether the reader is a student before deciding where they belong.
   */
  ...RETIRED_KEYS.map((key) => ({
    path: `/${RETIRED_PAGES[key]}`,
    element: <RetiredLegacyRedirect page={key} />,
  })),
];

/**
 * The whole route table, exported so the tests can mount the real thing in a
 * memory router rather than a hand-built copy of it. A copy is the one thing
 * these tests must not use: half of what they check is that the two
 * languages, the redirects and the dashboard are wired up the way this file
 * wires them.
 */
export const routes: RouteObject[] = [
  {
    // A splat, because everything under /admin is routed inside the lazy
    // module rather than here. No language prefix, now or ever.
    path: "/admin/*",
    element: (
      <AdminDocument>
        {/* Nothing while it loads. The chunk is small and local, and a
            spinner that appears for one frame is worse than a blank one. */}
        <Suspense fallback={null}>
          <AdminApp />
        </Suspense>
      </AdminDocument>
    ),
  },

  // "/" is the one address with no language and no page: it goes to whichever
  // language this visitor was last reading.
  { path: "/", element: <HomeRedirect /> },
  ...legacyRoutes,
  languageRoute,

  /*
   * Anything else at all: an address with no language that is not one of the
   * old ones either.
   *
   * It is not a page, and it says so — at the address as typed, in whichever
   * language this visitor was last reading. `LanguageRoute` is reused rather
   * than a second component: it already decides what to do when there is no
   * language it recognises, and that is exactly this case with the parameter
   * missing instead of wrong.
   */
  { path: "*", element: <LanguageRoute /> },
];

export const router = createBrowserRouter(routes);
