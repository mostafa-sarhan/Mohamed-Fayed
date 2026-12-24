import { Route, Routes } from "react-router-dom";
import { AuthLayout } from "../components/layout/AuthLayout";
import { SiteLayout } from "../components/layout/SiteLayout";
import { IS_DEV } from "../config/env";
import { RedirectIfAuthenticated } from "../features/auth/RedirectIfAuthenticated";
import { RequireAuth } from "../features/auth/RequireAuth";
import { AccountPage } from "../pages/AccountPage";
import { ComingSoon } from "../pages/ComingSoon";
import { ConfirmEmailPage } from "../pages/ConfirmEmailPage";
import { DeviceLimitPage } from "../pages/DeviceLimitPage";
import { ForgotPasswordPage } from "../pages/ForgotPasswordPage";
import { HomePage } from "../pages/HomePage";
import { LearnPage } from "../pages/LearnPage";
import { NotFoundPage } from "../pages/NotFoundPage";
import { LessonPage } from "../pages/LessonPage";
import { PrivacyPage } from "../pages/PrivacyPage";
import { RefundPage } from "../pages/RefundPage";
import { ResetPasswordPage } from "../pages/ResetPasswordPage";
import { SignInPage } from "../pages/SignInPage";
import { SignUpPage } from "../pages/SignUpPage";
import { TermsPage } from "../pages/TermsPage";
import { VerifyEmailPage } from "../pages/VerifyEmailPage";
import { PAGES } from "./paths";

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
export function SitePages({ open }: { open: boolean }) {
  // The holding build serves the holding page at every address inside a
  // language, and still at a language's own address.
  if (!open) return <ComingSoon />;

  return (
    <Routes>
      <Route element={<SiteLayout />}>
        <Route index element={<HomePage />} />

        {/*
         * The three policies: public, no guard, and inside the ordinary site
         * chrome. Nothing on them is about an account, and somebody deciding
         * whether to buy has to be able to read them without one.
         */}
        <Route path={PAGES.refund} element={<RefundPage />} />
        <Route path={PAGES.terms} element={<TermsPage />} />
        <Route path={PAGES.privacy} element={<PrivacyPage />} />
      </Route>

      {/**
       * The course, under no layout at all: it brings its own.
       *
       * The site chrome sells the course — anchors into the home page, a
       * marketing footer, a buy bar — and none of it belongs on the inside
       * of something already bought. Behind `RequireAuth` like the account
       * page; the server refuses anybody without a live enrolment, and the
       * page says so kindly rather than showing an empty course.
       */}
      <Route element={<RequireAuth />}>
        <Route path={PAGES.learn} element={<LearnPage />} />
        <Route path={`${PAGES.learn}/:lessonId`} element={<LessonPage />} />

        {/**
         * The account page, beside the course rather than inside the
         * sign-in shell.
         *
         * It used to live under `AuthLayout`, which was right when it was a
         * placeholder with an email address and a sign-out button on it.
         * It is now a full page with its own header and its own sections,
         * and inside that shell it drew two headers and the sign-in film
         * panel beside itself.
         */}
        <Route path={PAGES.account} element={<AccountPage />} />
      </Route>

      {/* Signing in and out, under their own bare layout. The guards sit
          between the layout and the pages so their spinner appears where the
          form would, instead of the chrome flashing in after it. */}
      <Route element={<AuthLayout />}>
        <Route element={<RedirectIfAuthenticated />}>
          <Route path={PAGES.login} element={<SignInPage />} />
          <Route path={PAGES.register} element={<SignUpPage />} />
          {/* Not signed in — that is the whole problem — so it belongs with
              the pages for people who are not. */}
          <Route path={PAGES.devices} element={<DeviceLimitPage />} />
        </Route>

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
          <Route path={PAGES.confirmEmail} element={<ConfirmEmailPage />} />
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
        <Route path={PAGES.forgotPassword} element={<ForgotPasswordPage />} />
        <Route path={PAGES.resetPassword} element={<ResetPasswordPage />} />
        <Route path={PAGES.verifyEmail} element={<VerifyEmailPage />} />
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
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
