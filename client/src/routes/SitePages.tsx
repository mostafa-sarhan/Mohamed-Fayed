import { lazy, Suspense, type ComponentType } from "react";
import { Route, Routes } from "react-router-dom";
import { AuthLayout } from "../components/layout/AuthLayout";
import { SiteLayout } from "../components/layout/SiteLayout";
import { IS_DEV } from "../config/env";
import { RedirectIfAuthenticated } from "../features/auth/RedirectIfAuthenticated";
import { RequireAuth } from "../features/auth/RequireAuth";
import { ComingSoon } from "../pages/ComingSoon";
import { HomePage } from "../pages/HomePage";
import { PAGES, RETIRED_KEYS, RETIRED_PAGES } from "./paths";
import { RetiredPage } from "./redirects";


/**
 * Every page but the home page, each in a chunk of its own.
 *
 * A visitor arrives at the home page. Before this, that one visit also
 * fetched the lesson player, the three policies and all of their text, the
 * six account pages and the payment screen — every page on the site, in both
 * languages, before the first one could be drawn.
 *
 * The home page itself stays in the first chunk, because splitting the page
 * somebody is already waiting for only adds a round trip to it. Everything
 * else is fetched when it is routed to, and Vite writes a modulepreload for
 * each one, so the chunk is usually already in flight by the time the route
 * matches.
 *
 * `fallback={null}` rather than a spinner, for the same reason the dashboard
 * gives: these chunks are small and local, and something that appears for one
 * frame and leaves is worse than a blank moment. The Suspense sits inside the
 * layout, so the header, the footer and the chrome stay on screen and only
 * the page area waits.
 */
function page(load: () => Promise<{ default: ComponentType }>) {
  const Loaded = lazy(load);
  return (
    <Suspense fallback={null}>
      <Loaded />
    </Suspense>
  );
}

const ContentPage = () => page(() => import("../pages/ContentPage").then((m) => ({ default: m.ContentPage })));
const PaymentPage = () => page(() => import("../pages/PaymentPage").then((m) => ({ default: m.PaymentPage })));
const ConfirmEmailPage = () => page(() => import("../pages/ConfirmEmailPage").then((m) => ({ default: m.ConfirmEmailPage })));
const DeviceLimitPage = () => page(() => import("../pages/DeviceLimitPage").then((m) => ({ default: m.DeviceLimitPage })));
const ForgotPasswordPage = () => page(() => import("../pages/ForgotPasswordPage").then((m) => ({ default: m.ForgotPasswordPage })));
const JoinPage = () => page(() => import("../pages/JoinPage").then((m) => ({ default: m.JoinPage })));
const LearnPage = () => page(() => import("../pages/LearnPage").then((m) => ({ default: m.LearnPage })));
const NotFoundPage = () => page(() => import("../pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage })));
const LessonPage = () => page(() => import("../pages/LessonPage").then((m) => ({ default: m.LessonPage })));
const PrivacyPage = () => page(() => import("../pages/PrivacyPage").then((m) => ({ default: m.PrivacyPage })));
const RefundPage = () => page(() => import("../pages/RefundPage").then((m) => ({ default: m.RefundPage })));
const ResetPasswordPage = () => page(() => import("../pages/ResetPasswordPage").then((m) => ({ default: m.ResetPasswordPage })));
const SignInPage = () => page(() => import("../pages/SignInPage").then((m) => ({ default: m.SignInPage })));
const SignUpPage = () => page(() => import("../pages/SignUpPage").then((m) => ({ default: m.SignUpPage })));
const TermsPage = () => page(() => import("../pages/TermsPage").then((m) => ({ default: m.TermsPage })));
const VerifyEmailPage = () => page(() => import("../pages/VerifyEmailPage").then((m) => ({ default: m.VerifyEmailPage })));
/**
 * Every public and student page, inside whichever language is in the address.
 *
 * These are routed here, in a nested table, rather than as children of
 * "/:lang" in the main one, and the reason is how the router ranks paths
 * rather than any preference for nesting. It scores a static segment far
 * above a parameter, so a child called "login" would make "/:lang/login" beat
 * "/admin/*" — and "/admin/login", the dashboard's own front door, would be
 * read as a language called "admin" and sent to the home page. Keeping the
 * page names down here leaves the main table with nothing but "/:lang/*",
 * which cannot outrank the dashboard whatever pages are added.
 *
 * It is also how AdminApp already routes itself, so there is one pattern in
 * this codebase rather than two.
 *
 * The paths still come from the one list in ./paths, so the two languages are
 * built from the same source and cannot fall out of step.
 */
/**
 * The language's own address — `/ar`, `/en` — which is the home page.
 *
 * Separate from `SitePages` because of how it is routed rather than what it
 * draws. A splat child does not match the empty remainder `/ar` leaves, so
 * that address needs an index route; an index route's path has no trailing
 * `*`, and a nested route table inside one makes React Router warn that
 * navigating deeper will stop matching. The sibling splat is what actually
 * catches those deeper addresses, so the warning is wrong about this table —
 * but a console with a warning in it is a console nobody reads.
 *
 * There is exactly one page it can be, so it is handed to the layout directly
 * and there is no table to warn about. Everything else goes through
 * `SitePages` as before.
 */
export function SiteHome({ open }: { open: boolean }) {
  if (!open) return <ComingSoon />;

  return (
    <SiteLayout>
      <HomePage />
    </SiteLayout>
  );
}

export function SitePages({ open }: { open: boolean }) {
  // The holding build serves the holding page at every address inside a
  // language, and still at a language's own address.
  if (!open) return <ComingSoon />;

  return (
    <Routes>
      <Route element={<SiteLayout />}>
        <Route index element={<HomePage />} />

        {/**
         * The join page, behind no guard: a visitor makes the account on it.
         * A student who already has the course is sent on to his lesson by
         * the page itself.
         */}
        <Route path={PAGES.join} element={JoinPage()} />

        {/**
         * The full content, behind no guard either, and for the same reason:
         * it is what somebody deciding whether to buy wants to read, and the
         * padlocks on it are a picture. What keeps a lesson shut is the
         * server, which this page asks for the free films and no others.
         */}
        <Route path={PAGES.content} element={ContentPage()} />

        {/*
         * The session id is a parameter, so this is one route rather than an
         * entry per payment. Mounted here with the rest so it keeps the
         * site's header and footer: somebody whose payment failed needs a way
         * out of this page, and the footer is it.
         */}
        <Route path={`${PAGES.payment}/:sessionId`} element={PaymentPage()} />

        {/*
         * The three policies: public, no guard, and inside the ordinary site
         * chrome. Nothing on them is about an account, and somebody deciding
         * whether to buy has to be able to read them without one.
         */}
        <Route path={PAGES.refund} element={RefundPage()} />
        <Route path={PAGES.terms} element={TermsPage()} />
        <Route path={PAGES.privacy} element={PrivacyPage()} />
      </Route>

      {/**
       * The course, under no layout at all: it brings its own.
       *
       * The site chrome sells the course — anchors into the home page, a
       * marketing footer, a buy bar — and none of it belongs on the inside
       * of something already bought. It carries the site's account menu
       * instead, which is what that chrome had worth keeping. Behind
       * `RequireAuth`; the server refuses anybody without a live enrolment,
       * and the page says so kindly rather than showing an empty course.
       */}
      <Route element={<RequireAuth />}>
        <Route path={PAGES.learn} element={LearnPage()} />
        <Route path={`${PAGES.learn}/:lessonId`} element={LessonPage()} />

      </Route>

      {/**
       * Addresses that used to be pages: the account page and the course
       * page.
       *
       * Outside every guard and every layout, because they draw nothing: they
       * send people on. They are routed at all because they are out in the
       * world — in emails already sent and in bookmarks — and an old link
       * that lands on the home page is a small betrayal every time somebody
       * follows it.
       */}
      {RETIRED_KEYS.map((key) => (
        <Route key={key} path={RETIRED_PAGES[key]} element={<RetiredPage page={key} />} />
      ))}

      {/* Signing in and out, under their own bare layout. The guards sit
          between the layout and the pages so their spinner appears where the
          form would, instead of the chrome flashing in after it. */}
      <Route element={<AuthLayout />}>
        <Route element={<RedirectIfAuthenticated />}>
          <Route path={PAGES.login} element={SignInPage()} />
          <Route path={PAGES.register} element={SignUpPage()} />
        </Route>

        {/**
         * The device screen, behind no guard, because it answers to two
         * kinds of visitor and the page itself is what tells them apart.
         *
         * Mid-sign-in, nothing is signed in — the server refused a third
         * device — and the page reads the state the refusal left behind.
         * Signed in, it is the list of this account's devices and the way to
         * sign one of them out, which is where that list went when the
         * account page was removed. Neither, and the page sends you to sign
         * in, which is what the guard here used to do for one of the two.
         */}
        <Route path={PAGES.devices} element={DeviceLimitPage()} />

        <Route element={<RequireAuth />}>
          {/**
           * The waiting room after signing up, behind the same guard as the
           * account page: it is about a specific account, it reads that
           * account's address and asks the server about it on a timer, and
           * there is nothing on it for somebody who is not signed in.
           *
           * It sends away anybody whose address is already confirmed, which
           * is what carries them on when the link is pressed in this tab.
           */}
          <Route path={PAGES.confirmEmail} element={ConfirmEmailPage()} />
        </Route>

        {/**
         * The three pages reached from a link in an inbox, behind no guard at
         * all — and deliberately not behind `RedirectIfAuthenticated`.
         *
         * Both of the others would be wrong here. Someone signed in can still
         * have a reset link to spend (the server revokes every session when
         * they do), and confirming an address is most often done *while*
         * signed in, straight after signing up. Bouncing either of them to the
         * home page would make a link in their inbox do nothing.
         */}
        <Route path={PAGES.forgotPassword} element={ForgotPasswordPage()} />
        <Route path={PAGES.resetPassword} element={ResetPasswordPage()} />
        <Route path={PAGES.verifyEmail} element={VerifyEmailPage()} />
      </Route>

      {/* A way to look at the holding page without touching .env. IS_DEV
          folds to false in a production build, so this route is dropped
          there rather than shipped. */}
      {IS_DEV && <Route path={PAGES.comingSoon} element={<ComingSoon />} />}

      {/*
       * An address that is not a page, inside a language that is.
       *
       * It says so, at the address that was asked for, in that language —
       * rather than redirecting to the home page, which used to happen and
       * looked exactly like the site working. A rotted link, a typo and a
       * page that was renamed are three different problems and the address
       * bar is the only thing that tells them apart.
       *
       * Last in the table, so it is reached only when no real page matched:
       * a route that exists is matched by the router before this one, and a
       * page still loading its own data is already mounted by then.
       */}
      <Route path="*" element={NotFoundPage()} />
    </Routes>
  );
}
