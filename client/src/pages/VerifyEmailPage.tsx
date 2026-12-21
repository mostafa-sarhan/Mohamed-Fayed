import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AUTH_ALT_LINE, AUTH_HEADING, AUTH_SUBHEADING } from "../components/auth/auth-text";
import { ErrorBanner } from "../components/auth/ErrorBanner";
import { Spinner } from "../components/auth/Spinner";
import { StatusBadge } from "../components/auth/StatusBadge";
import { SubmitButton } from "../components/auth/SubmitButton";
import {
  isRateLimited,
  postResendVerification,
  postVerifyEmail,
} from "../features/auth/email.api";
import { useAuth } from "../features/auth/useAuth";
import { useResendLock } from "../features/auth/use-resend-lock";
import { useLinkToken } from "../lib/use-link-token";
import { useNoReferrer } from "../lib/use-no-referrer";
import { safeNextPath } from "../lib/safe-next";
import { usePageTitle } from "../lib/use-page-title";

/**
 * Where the confirmation link lands.
 *
 * It confirms on load rather than behind a button: the person already pressed
 * one, in their inbox, and asking them to press another to make it count would
 * be asking twice for the same decision.
 *
 * The request must happen exactly once. The token is single-use, so a second
 * call would spend a token that the first call already spent and turn a
 * successful confirmation into the expired page. React's strict mode runs
 * every effect twice in development precisely to catch this, so the guard is
 * a ref set before the call goes out — refs survive the remount strict mode
 * simulates, which is what makes them the right tool here rather than state.
 */
export function VerifyEmailPage() {
  usePageTitle("Confirm your email");
  useNoReferrer();

  const token = useLinkToken();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { status, refresh } = useAuth();
  const resend = useResendLock();

  const [state, setState] = useState<"working" | "done" | "expired">(
    token === null ? "expired" : "working",
  );
  const [email, setEmail] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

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
        setBanner(
          isRateLimited(error)
            ? "Too many attempts. Try again in a few minutes."
            : "Something went wrong. Please try again.",
        );
      }
    })();
  }, [resend]);

  if (state === "working") {
    return (
      <div className="flex items-center gap-2.5 text-[14px] text-muted">
        <Spinner className="h-[18px] w-[18px]" />
        Confirming your email…
      </div>
    );
  }

  if (state === "done") {
    return (
      <>
        <StatusBadge icon="check" />
        <h1 className={AUTH_HEADING}>Email confirmed</h1>
        <p className={AUTH_SUBHEADING}>
          Thanks, <span className="font-semibold text-ink">{email}</span> is confirmed. You can
          enrol in the course now.
        </p>

        <div className="mt-7">
          <SubmitButton
            type="button"
            pending={false}
            pendingLabel=""
            onClick={() =>
              void navigate(safeNextPath(params.get("next")), { replace: true })
            }
          >
            Continue
          </SubmitButton>
        </div>
      </>
    );
  }

  return (
    <>
      <StatusBadge icon="clock" />
      <h1 className={AUTH_HEADING}>This link doesn&rsquo;t work any more</h1>
      <p className={AUTH_SUBHEADING}>
        Confirmation links work for 24 hours and only once. Send yourself a new one.
      </p>

      <div className="mt-5">
        <ErrorBanner message={banner} />
      </div>

      <div className="mt-7">
        {/* Signed in, so we can send one from here. Signed out, there is no
            account to send it to until they sign in — and /account is where
            the bar offering a resend lives. */}
        {status === "authenticated" ? (
          <SubmitButton
            type="button"
            pending={false}
            pendingLabel=""
            disabled={resend.locked}
            onClick={onResend}
          >
            {resend.locked ? `Sent — try again in ${resend.secondsLeft}s` : "Send a new link"}
          </SubmitButton>
        ) : (
          <SubmitButton
            type="button"
            pending={false}
            pendingLabel=""
            onClick={() => void navigate("/login?next=%2Faccount")}
          >
            Send a new link
          </SubmitButton>
        )}
      </div>

      <p className={`mt-7 ${AUTH_ALT_LINE}`}>
        <Link to="/" className="font-medium text-muted transition-colors duration-200 hover:text-ink">
          Go to the site
        </Link>
      </p>
    </>
  );
}
