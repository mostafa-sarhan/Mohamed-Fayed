import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AUTH_HEADING, AUTH_INLINE_LINK, AUTH_SUBHEADING } from "../../components/auth/auth-text";
import { StatusBadge } from "../../components/auth/StatusBadge";
import { SubmitButton } from "../../components/auth/SubmitButton";
import {
  postSetupCheck,
  postSetupPassword,
  postSetupTotpConfirm,
  postSetupTotpStart,
  type TotpEnrolment,
} from "../../features/admin/admin.api";
import { clearSetup, readSetup, writeSetup } from "../../features/admin/admin-storage";
import { isTokenInvalid } from "../../features/admin/admin-errors";
import { ApiError } from "../../lib/http";
import { useI18n } from "../../i18n/useAdminI18n";
import { useLinkToken } from "../../lib/use-link-token";
import { useNoReferrer } from "../../lib/use-no-referrer";
import { usePageTitle } from "../../lib/use-page-title";
import { SetupAuthenticatorStep } from "./SetupAuthenticatorStep";
import { SetupPasswordStep } from "./SetupPasswordStep";
import { SetupRecoveryCodesStep } from "./SetupRecoveryCodesStep";

type Step = "loading" | "password" | "authenticator" | "codes" | "expired" | "unreachable";

/**
 * Thrown by the step's own call when the link turns out to be dead.
 *
 * A named error rather than letting `ApiError` through, because what the step
 * does about it — hand the whole page over to the expired screen — is not
 * something it can work out from a status code without knowing which call it
 * came from.
 */
function linkInvalid(): Error {
  const error = new Error("The setup link is no longer usable.");
  error.name = "SetupLinkInvalid";
  return error;
}

/**
 * The three steps the owner's setup link opens.
 *
 * The token is the only credential here: there is no account to sign in to
 * yet, and no endpoint anywhere that would make one. It is taken out of the
 * address as soon as it has been read and this page asks the browser to send
 * no `Referer`, exactly as the students' reset-password page does.
 *
 * What is different is that it has to survive leaving. The authenticator is
 * another app, and a phone that switches to it will often reload this page on
 * the way back — so the token and, once asked for, the secret it enrolled are
 * kept in `sessionStorage` for the life of the tab. Keeping the secret is the
 * part that matters: `/setup/totp/start` mints a *new* pending secret each
 * time it is called, so asking again after a reload would quietly invalidate
 * the QR code already sitting in the owner's authenticator app.
 */
export function AdminSetupPage() {
  const { t } = useI18n();
  const words = t.admin.door.setup;

  usePageTitle(words.title);
  useNoReferrer();

  const navigate = useNavigate();

  const linkToken = useLinkToken();
  // The address wins; the stored one is what a reload falls back to.
  const [token] = useState<string | null>(() => linkToken ?? readSetup()?.token ?? null);

  const [step, setStep] = useState<Step>(token === null ? "expired" : "loading");
  /** Bumped by "Try again", which is the only thing that re-runs the check. */
  const [attempt, setAttempt] = useState(0);
  const [email, setEmail] = useState("");
  const [enrolment, setEnrolment] = useState<TotpEnrolment | null>(null);
  /** True once a pending secret has been replaced, so the page can say so. */
  const [rescan, setRescan] = useState(false);
  const [codes, setCodes] = useState<string[]>([]);

  const heading = useRef<HTMLHeadingElement>(null);

  // Focus follows the step so each one announces itself. Not on the first
  // render: nothing has moved yet, and the page has only just arrived.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    heading.current?.focus();
  }, [step]);

  const expire = useCallback((): void => {
    clearSetup();
    setStep("expired");
  }, []);

  /* -- opening the link --------------------------------------------------- */

  // StrictMode runs effects twice in development, and `/setup/check` is cheap
  // and idempotent — but the step it leads to is not, so it is guarded like
  // everything else here. The guard remembers which attempt it served, so
  // "Try again" gets through and a second mount does not.
  const checkedAttempt = useRef(-1);

  useEffect(() => {
    if (token === null || checkedAttempt.current === attempt) return;
    checkedAttempt.current = attempt;

    void (async () => {
      try {
        const result = await postSetupCheck(token);

        const stored = readSetup();
        // The stored enrolment belongs to the token that asked for it. A
        // second link replaces the first, and its secret with it.
        const carried = stored?.token === token ? stored.enrolment : undefined;

        writeSetup({ token, ...(carried ? { enrolment: carried } : {}) });
        setEmail(result.email);
        setEnrolment(carried ?? null);
        setStep(result.passwordSet ? "authenticator" : "password");
      } catch (error) {
        if (isTokenInvalid(error)) {
          expire();
          return;
        }

        // Not an answer about the link. Saying "expired" here would send the
        // owner off to ask for a new one over a dropped connection.
        if (error instanceof ApiError && error.isUnreachable) {
          setStep("unreachable");
          return;
        }

        expire();
      }
    })();
  }, [token, expire, attempt]);

  /* -- enrolling the app -------------------------------------------------- */

  // The one call on this page that must happen exactly once. Asking twice
  // replaces the secret, and the owner's app would be holding the old one.
  const starting = useRef(false);

  const startEnrolment = useCallback(async (): Promise<void> => {
    if (token === null || starting.current) return;
    starting.current = true;

    try {
      const started = await postSetupTotpStart(token);
      writeSetup({ token, enrolment: started });
      setEnrolment(started);
    } catch (error) {
      if (isTokenInvalid(error)) {
        expire();
        return;
      }

      // The password is not set after all — two tabs, or a link opened after
      // a reset. Back a step rather than onto a page with no QR code.
      if (error instanceof ApiError && error.code === "PASSWORD_REQUIRED") {
        setStep("password");
        return;
      }

      setStep("unreachable");
    } finally {
      starting.current = false;
    }
  }, [token, expire]);

  useEffect(() => {
    if (step !== "authenticator" || enrolment !== null) return;
    void startEnrolment();
  }, [step, enrolment, startEnrolment]);

  /* -- what each step does ------------------------------------------------ */

  const savePassword = useCallback(
    async (password: string): Promise<void> => {
      if (token === null) throw linkInvalid();

      try {
        await postSetupPassword(token, password);
      } catch (error) {
        if (isTokenInvalid(error)) throw linkInvalid();
        throw error;
      }
    },
    [token],
  );

  const confirmCode = useCallback(
    async (code: string): Promise<string[]> => {
      if (token === null) throw linkInvalid();

      try {
        const result = await postSetupTotpConfirm(token, code);
        // The link is spent and the secret is live. Nothing left here is
        // worth keeping, and the codes about to be shown are never written
        // down by this page at all.
        clearSetup();
        return result.recoveryCodes;
      } catch (error) {
        if (isTokenInvalid(error)) throw linkInvalid();
        throw error;
      }
    },
    [token],
  );

  /* -- the screens -------------------------------------------------------- */

  if (step === "loading") {
    // Nothing, not a spinner: this is one request against a server the page
    // has just been loaded from, and a placeholder of a different height to
    // the form that replaces it is a jump on the first thing the owner sees.
    return null;
  }

  if (step === "unreachable") {
    return (
      <>
        <h1 ref={heading} tabIndex={-1} className={`${AUTH_HEADING} focus:outline-none`}>
          {t.admin.door.unreachable.heading}
        </h1>
        <p className={AUTH_SUBHEADING}>{t.admin.door.unreachable.setupBody}</p>

        <div className="mt-7">
          <SubmitButton
            type="button"
            pending={false}
            pendingLabel=""
            onClick={() => {
              setStep("loading");
              setAttempt((previous) => previous + 1);
            }}
          >
            {t.admin.common.tryAgain}
          </SubmitButton>
        </div>
      </>
    );
  }

  if (step === "expired") {
    return (
      <>
        <StatusBadge icon="clock" />
        <h1 ref={heading} tabIndex={-1} className={`${AUTH_HEADING} focus:outline-none`}>
          {words.expired.title}
        </h1>
        <p className={AUTH_SUBHEADING}>{words.expired.body}</p>

        <p className={`mt-7 ${AUTH_SUBHEADING}`}>
          {words.expired.finishedLead}{" "}
          <Link to="/admin/login" className={AUTH_INLINE_LINK}>
            {words.expired.signIn}
          </Link>
        </p>
      </>
    );
  }

  if (step === "password") {
    return (
      <SetupPasswordStep
        email={email}
        heading={heading}
        save={savePassword}
        onDone={() => setStep("authenticator")}
        onExpired={expire}
      />
    );
  }

  if (step === "authenticator") {
    // The enrolment is on its way. Same reasoning as "loading" above.
    if (!enrolment) return null;

    return (
      <SetupAuthenticatorStep
        enrolment={enrolment}
        heading={heading}
        confirm={confirmCode}
        onConfirmed={(recoveryCodes) => {
          setCodes(recoveryCodes);
          setStep("codes");
        }}
        onExpired={expire}
        rescan={rescan}
        // Dropping the enrolment makes the effect ask for a new one. The flag
        // is what stops the swap being silent: the owner's app is still
        // holding the secret that has just been thrown away.
        onRestart={() => {
          setRescan(true);
          setEnrolment(null);
        }}
      />
    );
  }

  return (
    <SetupRecoveryCodesStep
      codes={codes}
      heading={heading}
      onFinish={() => void navigate("/admin/login", { replace: true })}
    />
  );
}
