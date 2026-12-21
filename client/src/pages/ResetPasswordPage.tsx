import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { AUTH_HEADING, AUTH_SUBHEADING } from "../components/auth/auth-text";
import { BackToSignIn } from "../components/auth/BackToSignIn";
import { ErrorBanner } from "../components/auth/ErrorBanner";
import { PasswordField } from "../components/auth/PasswordField";
import { StatusBadge } from "../components/auth/StatusBadge";
import { SubmitButton } from "../components/auth/SubmitButton";
import { resetPasswordSchema, type ResetPasswordValues } from "../features/auth/auth.schemas";
import { isTokenInvalid, postResetPassword } from "../features/auth/email.api";
import { useAuth } from "../features/auth/useAuth";
import { useServerError } from "../features/auth/use-server-error";
import { useLinkToken } from "../lib/use-link-token";
import { useNoReferrer } from "../lib/use-no-referrer";
import { usePageTitle } from "../lib/use-page-title";

/**
 * "Choose a new password", reached from the link in the email.
 *
 * Three states: the form, "password changed", and the dead-link state. The
 * last one is also what an address with no token at all gets — a link with no
 * token is a broken link, and there is nothing else the page could usefully do
 * with it.
 *
 * The token is taken out of the address as soon as it has been read, and this
 * page asks the browser to send no `Referer`: for the minutes before it is
 * spent, that string is the account. See `useLinkToken` and `useNoReferrer`.
 */
export function ResetPasswordPage() {
  usePageTitle("Choose a new password");
  useNoReferrer();

  const token = useLinkToken();
  const navigate = useNavigate();
  const { user, refresh } = useAuth();
  const server = useServerError();
  const { capture, clear } = server;

  const [state, setState] = useState<"form" | "done" | "expired">(
    token === null ? "expired" : "form",
  );

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: { password: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    if (!token) return;
    clear();

    try {
      await postResetPassword(token, values.password);
      setState("done");
      // Every session has just been revoked, this browser's included. Asking
      // the server who we are now is what turns the signed-in chrome off
      // instead of leaving it up until the next request fails.
      await refresh();
    } catch (error) {
      if (isTokenInvalid(error)) {
        setState("expired");
        return;
      }
      capture(error);
    }
  });

  if (state === "done") {
    return (
      <>
        <StatusBadge icon="check" />
        <h1 className={AUTH_HEADING}>Password changed</h1>
        <p className={AUTH_SUBHEADING}>
          You&rsquo;ve been signed out of all your devices. Sign in with your new password.
        </p>

        <div className="mt-7">
          <SubmitButton
            type="button"
            pending={false}
            pendingLabel=""
            onClick={() => void navigate("/login", { replace: true })}
          >
            Sign in
          </SubmitButton>
        </div>
      </>
    );
  }

  if (state === "expired") {
    return (
      <>
        <StatusBadge icon="clock" />
        <h1 className={AUTH_HEADING}>This link has expired</h1>
        <p className={AUTH_SUBHEADING}>
          Reset links work for 30 minutes and only once. Ask for a new one and use it straight
          away.
        </p>

        <div className="mt-7">
          <SubmitButton
            type="button"
            pending={false}
            pendingLabel=""
            onClick={() => void navigate("/forgot-password", { replace: true })}
          >
            Send a new link
          </SubmitButton>
        </div>

        <BackToSignIn />
      </>
    );
  }

  return (
    <>
      <h1 className={AUTH_HEADING}>Choose a new password</h1>
      <p className={AUTH_SUBHEADING}>
        {/* The address, when this browser happens to be signed in as them.
            Opening the link anywhere else there is no session to read it
            from, and the server will not hand it over for a reset. */}
        {user ? <>For <span className="font-semibold text-ink">{user.email}</span>. </> : null}
        You&rsquo;ll be signed out of all your devices.
      </p>

      <form
        onSubmit={(event) => void onSubmit(event)}
        noValidate
        className="mt-8"
        onChange={server.clear}
      >
        <ErrorBanner message={server.banner} />

        <PasswordField
          id="password"
          label="New password"
          placeholder="At least 8 characters"
          autoComplete="new-password"
          hint="Use at least 8 characters."
          error={errors.password?.message ?? server.fieldError("password")}
          {...register("password")}
        />

        <div className="mt-6">
          <SubmitButton pending={isSubmitting} pendingLabel="Saving…">
            Save new password
          </SubmitButton>
        </div>
      </form>
    </>
  );
}
