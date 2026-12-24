import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AUTH_ALT_LINE, AUTH_HEADING, AUTH_SUBHEADING } from "../components/auth/auth-text";
import { Email } from "../components/auth/Email";
import { ErrorBanner } from "../components/auth/ErrorBanner";
import { Spinner } from "../components/auth/Spinner";
import { StatusBadge } from "../components/auth/StatusBadge";
import { SubmitButton } from "../components/auth/SubmitButton";
import {
  isRateLimited,
  postResendVerification,
  postVerifyEmail,
} from "../features/auth/email.api";
import { afterSignIn } from "../features/auth/destinations";
import { useAuth } from "../features/auth/useAuth";
import { useResendLock } from "../features/auth/use-resend-lock";
import { useI18n } from "../i18n/useI18n";
import { formatNumber } from "../lib/relative-time";
import { localisedNext } from "../routes/paths";
import { useLinks } from "../routes/use-links";
import { useLinkToken } from "../lib/use-link-token";
import { useNoReferrer } from "../lib/use-no-referrer";
import { usePageTitle } from "../lib/use-page-title";

/**
 * Where the confirmation link lands.
 *
 * It confirms on load rather than behind a button: the person already pressed
 * one, in their inbox, and asking them to press another to make it count
 * would be asking twice for the same decision.
 *
 * The request must happen exactly once. The token is single-use, so a second
 * call would spend a token that the first call already spent and turn a
 * successful confirmation into the expired page. React's strict mode runs
 * every effect twice in development precisely to catch this, so the guard is
 * a ref set before the call goes out — refs survive the remount strict mode
 * simulates, which is what makes them the right tool here rather than state.
 */
export function VerifyEmailPage() {
  const { t, lang, locale } = useI18n();
  usePageTitle(t.auth.verify.title);
  useNoReferrer();

  const token = useLinkToken();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { status, user, refresh } = useAuth();
  const resend = useResendLock();
  const { to } = useLinks();

  const [state, setState] = useState<"working" | "done" | "expired">(
    token === null ? "expired" : "working",
  );
  const [email, setEmail] = useState<string | null>(null);
  /* Kept as a key, not a sentence, so it follows a language switch. */
  const [banner, setBanner] = useState<"rateLimited" | "generic" | null>(null);

  const asked = useRef(false);

  useEffect(() => {
    if (!token || asked.current) return;
    asked.current = true;

    void (async () => {
      try {
        const result = await postVerifyEmail(token);
        setEmail(result.email);
        setState("done");
        // So the confirm-email bar goes away now rather than on the next load.
        await refresh();
      } catch {
        // Every refusal reads the same from here: expired, already used,
        // forged, or the server being unreachable. In each case the way
        // forward is a new link, which is what this state offers.
        setState("expired");
      }
    })();
  }, [token, refresh]);

  const onResend = useCallback(() => {
    setBanner(null);
    resend.start();

    void (async () => {
      try {
        await postResendVerification();
      } catch (error) {
        setBanner(isRateLimited(error) ? "rateLimited" : "generic");
      }
    })();
  }, [resend]);

  if (state === "working") {
    return (
      <div className="flex items-center gap-2.5 text-[14px] text-muted">
        <Spinner className="h-[18px] w-[18px]" />
        {t.auth.verify.working}
      </div>
    );
  }

  if (state === "done") {
    return (
      <>
        <StatusBadge icon="check" />
        <h1 className={AUTH_HEADING}>{t.auth.verify.doneHeading}</h1>
        <p className={AUTH_SUBHEADING}>
          {t.auth.verify.doneLead} <Email>{email ?? ""}</Email> {t.auth.verify.doneTail}
        </p>

        <div className="mt-7">
          {/*
            * "Continue" goes wherever a sign-in would go.
            *
            * This is the last step of signing up: somebody read the course
            * page, typed a discount code, was asked for an account, made one
            * and has just pressed the link in their inbox. The one function
            * that decides where a signed-in person belongs sends them back
            * to the payment section, with the code they typed still in the
            * box. It used to be `localisedNext` alone, and because the email
            * carries no `next`, that meant the home page — the top of a page
            * they had already read, with the price three screens down.
            *
            * A safe `next` still wins, and `afterSignIn` is what honours it.
            * With no session — the link was opened in another browser, which
            * is common — there is no account to route and the old fallback
            * stands.
            */}
          <SubmitButton
            type="button"
            pending={false}
            pendingLabel=""
            onClick={() =>
              void navigate(
                user === null
                  ? localisedNext(lang, params.get("next"))
                  : afterSignIn({ user, lang, next: params.get("next") }),
                { replace: true },
              )
            }
          >
            {t.common.continue}
          </SubmitButton>
        </div>
      </>
    );
  }

  const bannerText =
    banner === "rateLimited"
      ? t.errors.banners.rateLimited
      : banner === "generic"
        ? t.errors.generic
        : null;

  return (
    <>
      <StatusBadge icon="clock" />
      <h1 className={AUTH_HEADING}>{t.auth.verify.expiredHeading}</h1>
      <p className={AUTH_SUBHEADING}>{t.auth.verify.expiredSubheading}</p>

      <div className="mt-5">
        <ErrorBanner message={bannerText} />
      </div>

      <div className="mt-7">
        {/* Signed in, so we can send one from here. Signed out, there is no
            account to send it to until they sign in — so the button takes
            them to the form, with the course page as the way back. */}
        {status === "authenticated" ? (
          <SubmitButton
            type="button"
            pending={false}
            pendingLabel=""
            disabled={resend.locked}
            onClick={onResend}
          >
            {resend.locked
              ? t.auth.verify.resentIn(formatNumber(resend.secondsLeft, locale))
              : t.auth.verify.resend}
          </SubmitButton>
        ) : (
          <SubmitButton
            type="button"
            pending={false}
            pendingLabel=""
            onClick={() => void navigate(to("login", { next: to("course") }))}
          >
            {t.auth.verify.resend}
          </SubmitButton>
        )}
      </div>

      <p className={`mt-7 ${AUTH_ALT_LINE}`}>
        <Link
          to={to("home")}
          className="font-medium text-muted transition-colors duration-200 hover:text-ink"
        >
          {t.auth.verify.goToSite}
        </Link>
      </p>
    </>
  );
}
