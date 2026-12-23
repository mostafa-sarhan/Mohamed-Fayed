import { useCallback } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AUTH_ALT_LINE,
  AUTH_HEADING,
  AUTH_INLINE_LINK,
  AUTH_SUBHEADING,
} from "../components/auth/auth-text";
import { ErrorBanner } from "../components/auth/ErrorBanner";
import { GoogleButton } from "../components/auth/GoogleButton";
import { PasswordField } from "../components/auth/PasswordField";
import { SubmitButton } from "../components/auth/SubmitButton";
import { TextField } from "../components/auth/TextField";
import { signUpSchema, type SignUpValues } from "../features/auth/auth.schemas";
import {
  useLocalisedResolver,
  useRevalidateOnLanguageChange,
} from "../features/auth/use-localised-form";
import { useAuth } from "../features/auth/useAuth";
import { useServerError } from "../features/auth/use-server-error";
import { devicesFrom, isDeviceLimit } from "../features/auth/devices.api";
import { useI18n } from "../i18n/useI18n";
import { localisedNext } from "../routes/paths";
import { useLinks } from "../routes/use-links";
import { usePageTitle } from "../lib/use-page-title";

export function SignUpPage() {
  const { t, lang } = useI18n();
  usePageTitle(t.auth.signUp.title);

  const { signUp, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const server = useServerError();
  const { capture, clear } = server;
  const { to } = useLinks();

  /** See SignInPage: a device limit is a redirect, not a form error. */
  const afterCredentials = useCallback(
    async (error: unknown): Promise<void> => {
      if (!isDeviceLimit(error)) {
        capture(error);
        return;
      }
      await navigate(to("devices"), {
        replace: true,
        state: { devices: devicesFrom(error), next: localisedNext(lang, params.get("next")) },
      });
    },
    [capture, navigate, params, lang, to],
  );

  const {
    register,
    handleSubmit,
    getValues,
    trigger,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<SignUpValues>({
    resolver: useLocalisedResolver<SignUpValues>(signUpSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: { name: "", email: "", password: "" },
  });

  useRevalidateOnLanguageChange(trigger, isSubmitted);

  const onSubmit = handleSubmit(async (values) => {
    clear();
    try {
      await signUp({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
      });
      await navigate(localisedNext(lang, params.get("next")), { replace: true });
    } catch (error) {
      await afterCredentials(error);
    }
  });

  const onGoogle = useCallback(
    (credential: string) => {
      clear();
      void (async () => {
        try {
          await signInWithGoogle(credential);
          await navigate(localisedNext(lang, params.get("next")), { replace: true });
        } catch (error) {
          await afterCredentials(error);
        }
      })();
    },
    [signInWithGoogle, navigate, params, clear, afterCredentials, lang],
  );

  const next = params.get("next");

  function signInHref(withEmail: boolean): string {
    return to("login", {
      email: withEmail ? getValues("email").trim() : null,
      next,
    });
  }

  return (
    <>
      <h1 className={AUTH_HEADING}>{t.auth.signUp.heading}</h1>
      <p className={AUTH_SUBHEADING}>{t.auth.signUp.subheading}</p>

      <form
        onSubmit={(event) => void onSubmit(event)}
        noValidate
        className="mt-8"
        onChange={server.clear}
      >
        <ErrorBanner message={server.banner} />

        <GoogleButton onCredential={onGoogle} />

        <TextField
          id="name"
          label={t.auth.fields.name}
          type="text"
          placeholder={t.auth.fields.namePlaceholder}
          autoComplete="name"
          error={errors.name?.message ?? server.fieldError("name")}
          {...register("name")}
        />

        <div className="mt-[18px]">
          <TextField
            id="email"
            label={t.auth.fields.email}
            type="email"
            placeholder={t.auth.fields.emailPlaceholder}
            autoComplete="email"
            error={errors.email?.message ?? server.fieldError("email")}
            errorAction={
              server.offerSignIn ? (
                <Link
                  to={signInHref(true)}
                  className="font-semibold text-ink underline underline-offset-2"
                >
                  {t.auth.signUp.signInInstead}
                </Link>
              ) : null
            }
            {...register("email")}
          />
        </div>

        <div className="mt-[18px]">
          <PasswordField
            id="password"
            label={t.auth.fields.password}
            placeholder={t.auth.fields.passwordMinPlaceholder}
            autoComplete="new-password"
            hint={t.auth.fields.passwordHint}
            error={errors.password?.message ?? server.fieldError("password")}
            {...register("password")}
          />
        </div>

        <div className="mt-6">
          <SubmitButton pending={isSubmitting} pendingLabel={t.auth.signUp.pending}>
            {t.auth.signUp.submit}
          </SubmitButton>
        </div>

        <p className="mt-4 text-center text-[12.5px] leading-[1.5] text-muted">
          {t.auth.signUp.termsLead} <LegalName>{t.auth.signUp.terms}</LegalName>{" "}
          {t.auth.signUp.termsAnd} <LegalName>{t.auth.signUp.privacy}</LegalName>
          {t.auth.signUp.termsTail}
        </p>
      </form>

      <p className={`mt-6 ${AUTH_ALT_LINE}`}>
        {t.auth.signUp.haveAccount}{" "}
        <Link to={signInHref(false)} className={AUTH_INLINE_LINK}>
          {t.auth.signUp.signIn}
        </Link>
      </p>
    </>
  );
}

/**
 * The terms and the privacy policy, named but not linked.
 *
 * Neither page exists yet. A link to a page that is not there would be worse
 * than none at all on this line in particular: it is the line someone reads
 * when they want to know what they are agreeing to. They are named in
 * emphasis so the sentence still reads, and become links in the stage that
 * writes the two pages — see config/site.ts, which already holds their slots.
 */
function LegalName({ children }: { children: string }) {
  return <span className="font-medium text-ink">{children}</span>;
}
