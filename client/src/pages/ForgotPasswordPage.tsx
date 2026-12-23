import { useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import { useSearchParams } from "react-router-dom";
import { AUTH_HEADING, AUTH_SUBHEADING } from "../components/auth/auth-text";
import { BackToSignIn } from "../components/auth/BackToSignIn";
import { Email } from "../components/auth/Email";
import { ErrorBanner } from "../components/auth/ErrorBanner";
import { GhostButton } from "../components/auth/GhostButton";
import { InfoNote } from "../components/auth/InfoNote";
import { StatusBadge } from "../components/auth/StatusBadge";
import { SubmitButton } from "../components/auth/SubmitButton";
import { TextField } from "../components/auth/TextField";
import { forgotPasswordSchema, type ForgotPasswordValues } from "../features/auth/auth.schemas";
import {
  useLocalisedResolver,
  useRevalidateOnLanguageChange,
} from "../features/auth/use-localised-form";
import { postForgotPassword } from "../features/auth/email.api";
import { useResendLock } from "../features/auth/use-resend-lock";
import { useServerError } from "../features/auth/use-server-error";
import { useI18n } from "../i18n/useI18n";
import { formatNumber } from "../lib/relative-time";
import { usePageTitle } from "../lib/use-page-title";

/**
 * "Forgot your password?" — two states: the form, then "check your email".
 *
 * The second state is careful about what it claims. It says *if* an account
 * exists for that address, because the server will not say whether one does
 * and neither should this page: a screen that said "no account with that
 * email" would turn the form into a way to test a list of addresses. It shows
 * the address back, which is the useful part — the commonest reason a link
 * never arrives is a typo, and seeing it is how anyone notices.
 */
export function ForgotPasswordPage() {
  const { t, locale } = useI18n();
  usePageTitle(t.auth.forgot.title);

  const [params] = useSearchParams();
  const server = useServerError();
  const { capture, clear } = server;
  const resend = useResendLock();

  /** The address the link went to, and the marker that it was sent. */
  const [sentTo, setSentTo] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    trigger,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<ForgotPasswordValues>({
    resolver: useLocalisedResolver<ForgotPasswordValues>(forgotPasswordSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    // Arriving from "Forgot password?" on the sign-in form, which passes along
    // whatever was typed there. No reason to make them type it twice.
    defaultValues: { email: params.get("email") ?? "" },
  });

  useRevalidateOnLanguageChange(trigger, isSubmitted);

  const onSubmit = handleSubmit(async (values) => {
    clear();
    const email = values.email.trim();
    try {
      await postForgotPassword(email);
      setSentTo(email);
      // The first send counts against the countdown too: the next press is a
      // resend, whatever the button it sits on says.
      resend.start();
    } catch (error) {
      capture(error);
    }
  });

  const onResend = useCallback(() => {
    if (!sentTo) return;
    clear();
    resend.start();

    void (async () => {
      try {
        await postForgotPassword(sentTo);
      } catch (error) {
        capture(error);
      }
    })();
  }, [sentTo, clear, capture, resend]);

  if (sentTo !== null) {
    return (
      <>
        <StatusBadge icon="mail" />
        <h1 className={AUTH_HEADING}>{t.auth.forgot.sentHeading}</h1>
        <p className={AUTH_SUBHEADING}>
          {t.auth.forgot.sentLead} <Email>{sentTo}</Email> {t.auth.forgot.sentTail}
        </p>

        <div className="mt-5">
          <ErrorBanner message={server.banner} />
        </div>

        <InfoNote>{t.auth.forgot.note}</InfoNote>

        <div className="mt-6">
          <GhostButton disabled={resend.locked} onClick={onResend}>
            {resend.locked
              ? t.auth.forgot.resendIn(formatNumber(resend.secondsLeft, locale))
              : t.auth.forgot.resend}
          </GhostButton>
        </div>

        <BackToSignIn />
      </>
    );
  }

  return (
    <>
      <h1 className={AUTH_HEADING}>{t.auth.forgot.heading}</h1>
      <p className={AUTH_SUBHEADING}>{t.auth.forgot.subheading}</p>

      <form
        onSubmit={(event) => void onSubmit(event)}
        noValidate
        className="mt-8"
        onChange={server.clear}
      >
        <ErrorBanner message={server.banner} />

        <TextField
          id="email"
          label={t.auth.fields.email}
          type="email"
          placeholder={t.auth.fields.emailPlaceholder}
          autoComplete="email"
          error={errors.email?.message ?? server.fieldError("email")}
          {...register("email")}
        />

        <div className="mt-6">
          <SubmitButton pending={isSubmitting} pendingLabel={t.auth.forgot.pending}>
            {t.auth.forgot.submit}
          </SubmitButton>
        </div>
      </form>

      <BackToSignIn />
    </>
  );
}
