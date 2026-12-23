import { useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { AUTH_HEADING, AUTH_SUBHEADING } from "../components/auth/auth-text";
import { BackToSignIn } from "../components/auth/BackToSignIn";
import { Email } from "../components/auth/Email";
import { ErrorBanner } from "../components/auth/ErrorBanner";
import { PasswordField } from "../components/auth/PasswordField";
import { StatusBadge } from "../components/auth/StatusBadge";
import { SubmitButton } from "../components/auth/SubmitButton";
import { resetPasswordSchema, type ResetPasswordValues } from "../features/auth/auth.schemas";
import {
  useLocalisedResolver,
  useRevalidateOnLanguageChange,
} from "../features/auth/use-localised-form";
import { isTokenInvalid, postResetPassword } from "../features/auth/email.api";
import { useAuth } from "../features/auth/useAuth";
import { useServerError } from "../features/auth/use-server-error";
import { useI18n } from "../i18n/useI18n";
import { useLinks } from "../routes/use-links";
import { useLinkToken } from "../lib/use-link-token";
import { useNoReferrer } from "../lib/use-no-referrer";
import { usePageTitle } from "../lib/use-page-title";

/**
 * "Choose a new password", reached from the link in the email.
 *
 * Three states: the form, "password changed", and the dead-link state. The
 * last one is also what an address with no token at all gets — a link with no
 * token is a broken link, and there is nothing else the page could usefully
 * do with it.
 *
 * The token is taken out of the address as soon as it has been read, and this
 * page asks the browser to send no `Referer`: for the minutes before it is
 * spent, that string is the account. See `useLinkToken` and `useNoReferrer`.
 */
export function ResetPasswordPage() {
  const { t } = useI18n();
  usePageTitle(t.auth.reset.title);
  useNoReferrer();

  const token = useLinkToken();
  const navigate = useNavigate();
  const { user, refresh } = useAuth();
  const server = useServerError();
  const { capture, clear } = server;
  const { to } = useLinks();

  const [state, setState] = useState<"form" | "done" | "expired">(
    token === null ? "expired" : "form",
  );

  const {
    register,
    handleSubmit,
    trigger,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<ResetPasswordValues>({
    resolver: useLocalisedResolver<ResetPasswordValues>(resetPasswordSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: { password: "" },
  });

  useRevalidateOnLanguageChange(trigger, isSubmitted);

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
        <h1 className={AUTH_HEADING}>{t.auth.reset.doneHeading}</h1>
        <p className={AUTH_SUBHEADING}>{t.auth.reset.doneSubheading}</p>

        <div className="mt-7">
          <SubmitButton
            type="button"
            pending={false}
            pendingLabel=""
            onClick={() => void navigate(to("login"), { replace: true })}
          >
            {t.auth.reset.doneAction}
          </SubmitButton>
        </div>
      </>
    );
  }

  if (state === "expired") {
    return (
      <>
        <StatusBadge icon="clock" />
        <h1 className={AUTH_HEADING}>{t.auth.reset.expiredHeading}</h1>
        <p className={AUTH_SUBHEADING}>{t.auth.reset.expiredSubheading}</p>

        <div className="mt-7">
          <SubmitButton
            type="button"
            pending={false}
            pendingLabel=""
            onClick={() => void navigate(to("forgotPassword"), { replace: true })}
          >
            {t.auth.reset.expiredAction}
          </SubmitButton>
        </div>

        <BackToSignIn />
      </>
    );
  }

  return (
    <>
      <h1 className={AUTH_HEADING}>{t.auth.reset.heading}</h1>
      <p className={AUTH_SUBHEADING}>
        {/* The address, when this browser happens to be signed in as them.
            Opening the link anywhere else there is no session to read it
            from, and the server will not hand it over for a reset. */}
        {user ? (
          <>
            {t.auth.reset.forLead} <Email>{user.email}</Email>.{" "}
          </>
        ) : null}
        {t.auth.reset.subheading}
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
          label={t.auth.fields.newPassword}
          placeholder={t.auth.fields.passwordMinPlaceholder}
          autoComplete="new-password"
          hint={t.auth.fields.passwordHint}
          error={errors.password?.message ?? server.fieldError("password")}
          {...register("password")}
        />

        <div className="mt-6">
          <SubmitButton pending={isSubmitting} pendingLabel={t.auth.reset.pending}>
            {t.auth.reset.submit}
          </SubmitButton>
        </div>
      </form>
    </>
  );
}
