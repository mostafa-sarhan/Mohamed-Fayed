import { useEffect, useRef, useState, type FormEvent } from "react";
import { AUTH_HEADING, AUTH_SUBHEADING } from "../../components/auth/auth-text";
import { ErrorBanner } from "../../components/auth/ErrorBanner";
import { InfoNote } from "../../components/auth/InfoNote";
import { PasswordField } from "../../components/auth/PasswordField";
import { SubmitButton } from "../../components/auth/SubmitButton";
import { TextField } from "../../components/auth/TextField";
import { CodeInput } from "../../components/admin/CodeInput";
import { BRAND_NAME } from "../../components/layout/nav-links";
import { ERROR_TEXT } from "../../components/auth/field-styles";
import { ApiError } from "../../lib/http";
import { postAdminLogin, postAdminVerify } from "../../features/admin/admin.api";
import { clearCodeStep, codeStepIsLive, markCodeStep } from "../../features/admin/admin-storage";
import { describeAdminError, isAboutTheFields } from "../../features/admin/admin-errors";
import { useAdminSession } from "../../features/admin/useAdminSession";
import { usePageTitle } from "../../lib/use-page-title";

/**
 * The server ends a challenge after five wrong codes, and says so with the
 * same refusal it gives a single wrong one. Counting here is what lets the
 * page explain that starting again is now the only way forward, instead of
 * repeating "that didn't match" at someone whose challenge is already dead.
 */
const MAX_CODE_ATTEMPTS = 5;

const TOO_MANY = "Too many wrong codes. Start again with your password.";

type Step = "password" | "code" | "recovery";

export function AdminLoginPage() {
  usePageTitle("Sign in to your dashboard");

  const { reload, noteRecoveryCodesLeft, signOutNotice, dismissSignOutNotice } =
    useAdminSession();

  // Resumes the code step after a reload — which is what a phone does when it
  // comes back from the authenticator app. Only a timestamp is stored: the
  // challenge itself is a cookie the server set, and the email and password
  // are never written down anywhere.
  const [step, setStep] = useState<Step>(() => (codeStepIsLive() ? "code" : "password"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");

  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  /** Whether the last failure was about the credentials, not about the trip. */
  const [refused, setRefused] = useState(false);
  const [attempts, setAttempts] = useState(0);

  /**
   * Why the owner is here, when something sent them.
   *
   * Five wrong codes on the Account page ends the session, and without a
   * word the sign-in page reads as the site having lost it rather than as
   * the thing they just did. Read once into local state and forgotten in
   * the provider, so a reload is a new visit with nothing to say.
   */
  const [arrivalNotice] = useState(signOutNotice);
  useEffect(() => {
    if (signOutNotice !== null) dismissSignOutNotice();
  }, [signOutNotice, dismissSignOutNotice]);

  const heading = useRef<HTMLHeadingElement>(null);
  const codeField = useRef<HTMLInputElement>(null);
  const recoveryField = useRef<HTMLInputElement>(null);

  // Focus follows the step, so a screen reader is told where it has arrived
  // rather than being left on a button that is no longer on the page. Skipped
  // on the first render: nothing moved, and stealing focus on load is rude.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      // A page that opened straight onto the code step was reloaded on the
      // way back from the authenticator app. The code is the one thing that
      // person wants to do, so give it the keyboard.
      if (step === "code") codeField.current?.focus();
      return;
    }
    heading.current?.focus();
  }, [step]);

  function fail(error: unknown, at: Step): void {
    setMessage(describeAdminError(error, at === "recovery" ? "recoveryCode" : at));
    // Whether the fields themselves are in question, which is not the same as
    // whether something went wrong: see isAboutTheFields.
    setRefused(isAboutTheFields(error));
  }

  async function submitPassword(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setMessage(null);
    setRefused(false);

    try {
      await postAdminLogin(email.trim(), password);
      markCodeStep();
      setAttempts(0);
      setCode("");
      setStep("code");
    } catch (error) {
      fail(error, "password");
    } finally {
      setPending(false);
    }
  }

  /**
   * One path for both kinds of second factor.
   *
   * Six digits and `xxxx-xxxx` go to the same endpoint in the same field, and
   * they share one allowance: five wrong answers end the challenge whichever
   * kind they were, so the count cannot live on one step or the other.
   */
  async function verify(value: string): Promise<void> {
    if (pending || !value) return;

    setPending(true);
    setMessage(null);

    try {
      const result = await postAdminVerify(value);
      clearCodeStep();

      // Only sent when a recovery code was spent. The dashboard mentions it
      // once, because a code that is gone is worth noticing.
      if (typeof result.recoveryCodesLeft === "number") {
        noteRecoveryCodesLeft(result.recoveryCodesLeft);
      }

      // No navigation here: `reload` flips the session to signed in, and the
      // guard on this route is what moves to the dashboard. Doing both would
      // race, and one of the two would win silently.
      await reload();
    } catch (error) {
      // Only a refusal counts. A 429 was never checked against the challenge,
      // and a request that never arrived was not an attempt at all — counting
      // either would march someone back to the password step over a bad
      // connection.
      const refused = error instanceof ApiError && error.status === 401;
      const used = refused ? attempts + 1 : attempts;
      setAttempts(used);

      if (refused && used >= MAX_CODE_ATTEMPTS) {
        clearCodeStep();
        setCode("");
        setPassword("");
        setMessage(TOO_MANY);
        setStep("password");
        return;
      }

      setCode("");
      fail(error, step);
      // Cleared and focused, so the next attempt is a matter of typing rather
      // than first finding the field and emptying it.
      (step === "recovery" ? recoveryField : codeField).current?.focus();
    } finally {
      setPending(false);
    }
  }

  function toStep(next: Step): void {
    setMessage(null);
    setCode("");
    setStep(next);
  }

  function back(): void {
    clearCodeStep();
    setAttempts(0);
    setPassword("");
    toStep("password");
  }

  /* -- the password ------------------------------------------------------- */

  if (step === "password") {
    return (
      <>
        <h1 ref={heading} tabIndex={-1} className={`${AUTH_HEADING} focus:outline-none`}>
          Sign in to your dashboard
        </h1>
        <p className={AUTH_SUBHEADING}>For the course owner only.</p>

        <form onSubmit={(event) => void submitPassword(event)} noValidate className="mt-8">
          <ErrorBanner message={message ?? arrivalNotice} />

          <TextField
            id="admin-email"
            label="Email"
            type="email"
            inputMode="email"
            autoComplete="username"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            // Marked without a message of its own: the banner explains it
            // once, and neither field is known to be the wrong one — only
            // that one of the two is. A failure that says nothing about
            // either, such as the server being down, leaves them alone.
            error={refused ? "" : undefined}
          />

          <div className="mt-5">
            <PasswordField
              id="admin-password"
              label="Password"
              autoComplete="current-password"
              placeholder="Your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              error={refused ? "" : undefined}
            />
          </div>

          <div className="mt-6">
            <SubmitButton
              pending={pending}
              pendingLabel="Checking…"
              disabled={!email.trim() || !password}
            >
              Continue
            </SubmitButton>
          </div>
        </form>
      </>
    );
  }

  /* -- a recovery code ---------------------------------------------------- */

  if (step === "recovery") {
    return (
      <>
        <h1 ref={heading} tabIndex={-1} className={`${AUTH_HEADING} focus:outline-none`}>
          Use a recovery code
        </h1>
        <p className={AUTH_SUBHEADING}>
          Enter one of the recovery codes you saved when you set up your dashboard. Each code
          works once.
        </p>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void verify(code.trim());
          }}
          noValidate
          className="mt-8"
        >
          <TextField
            id="admin-recovery-code"
            ref={recoveryField}
            label="Recovery code"
            autoComplete="one-time-code"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="xxxx-xxxx"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            error={message ?? undefined}
          />

          <div className="mt-6">
            <SubmitButton pending={pending} pendingLabel="Checking…" disabled={!code.trim()}>
              Sign in
            </SubmitButton>
          </div>
        </form>

        <button
          type="button"
          onClick={() => toStep("code")}
          className="mt-5 flex h-11 cursor-pointer items-center border-0 bg-transparent p-0 text-[14px] font-medium text-muted transition-colors duration-200 hover:text-ink"
        >
          ← Use your authenticator app
        </button>

        <InfoNote>
          Lost your phone? After you sign in, connect your new phone from Account &rarr; Security.
          That also gives you a fresh set of codes.
        </InfoNote>
      </>
    );
  }

  /* -- the code from the app ---------------------------------------------- */

  return (
    <>
      <h1 ref={heading} tabIndex={-1} className={`${AUTH_HEADING} focus:outline-none`}>
        Enter your code
      </h1>
      <p className={AUTH_SUBHEADING}>
        Open your authenticator app and type the 6-digit code for {BRAND_NAME}.
      </p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void verify(code);
        }}
        noValidate
        className="mt-8"
      >
        <CodeInput
          id="admin-code"
          ref={codeField}
          label="6-digit code"
          value={code}
          onChange={setCode}
          onComplete={(value) => void verify(value)}
          invalid={message !== null}
          describedBy="admin-code-message"
        />

        {/* The height is held whether or not there is a message, so the
            button does not jump up the page the moment a code is refused. */}
        <p id="admin-code-message" role="alert" className={`${ERROR_TEXT} mb-4 min-h-5`}>
          {message}
        </p>

        <SubmitButton pending={pending} pendingLabel="Checking…" disabled={code.length < 6}>
          Verify and sign in
        </SubmitButton>
      </form>

      <div className="mt-2 flex justify-between">
        <button
          type="button"
          onClick={back}
          className="flex h-11 cursor-pointer items-center border-0 bg-transparent p-0 text-[14px] font-medium text-muted transition-colors duration-200 hover:text-ink"
        >
          ← Back
        </button>
        <button
          type="button"
          onClick={() => toStep("recovery")}
          className="flex h-11 cursor-pointer items-center border-0 bg-transparent p-0 text-[14px] font-medium text-muted transition-colors duration-200 hover:text-ink"
        >
          Use a recovery code
        </button>
      </div>
    </>
  );
}
