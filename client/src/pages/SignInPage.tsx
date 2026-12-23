import { useCallback } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  AUTH_ALT_LINE,
  AUTH_HEADING,
  AUTH_INLINE_LINK,
  AUTH_SUBHEADING,
} from "../components/auth/auth-text";
import { ErrorBanner } from "../components/auth/ErrorBanner";
import { ForgotPasswordLink } from "../components/auth/ForgotPasswordLink";
import { GoogleButton } from "../components/auth/GoogleButton";
import { PasswordField } from "../components/auth/PasswordField";
import { SubmitButton } from "../components/auth/SubmitButton";
import { TextField } from "../components/auth/TextField";
import { signInSchema, type SignInValues } from "../features/auth/auth.schemas";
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

export function SignInPage() {
  const { t, lang } = useI18n();
  usePageTitle(t.auth.signIn.title);

  const { signIn, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const server = useServerError();
  const { capture, clear } = server;
  const location = useLocation();
  const { to } = useLinks();

  /**
   * Where to go once the server has accepted the credentials.
   *
   * A device limit is not a failed sign-in: the password was right and the
   * refusal came with both the list of devices and a challenge cookie. The
   * list travels in router state rather than the URL — it is about the
   * account, and it has no business in history or in a shared link.
   */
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

  // Arriving from "Sign in instead" on the sign-up page: the email is already
  // known, so do not make them type it twice.
  const prefilledEmail = params.get("email") ?? "";

  const {
    register,
    handleSubmit,
    watch,
    trigger,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<SignInValues>({
    resolver: useLocalisedResolver<SignInValues>(signInSchema),
    // Nothing is wrong until the form is sent; after that, a field that was
    // flagged rechecks as it is typed so the message clears itself.
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: { email: prefilledEmail, password: "" },
  });

  // A message already on screen changes language with the page around it.
  useRevalidateOnLanguageChange(trigger, isSubmitted);

  const onSubmit = handleSubmit(async (values) => {
    clear();
    try {
      await signIn({ email: values.email.trim(), password: values.password });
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
    // clear is stable; `server` itself is rebuilt each render.
    [signInWithGoogle, navigate, params, clear, afterCredentials, lang],
  );

  const registerHref = to("register", { next: params.get("next") });

  // Set when the device page sends someone back: its challenge expired, and
  // the explanation belongs here rather than on a page they have left.
  const handoffState = location.state as { banner?: unknown } | null;
  const handoffBanner = handoffState?.banner === "challengeExpired"
    ? t.errors.devices.challengeExpired
    : null;

  return (
    <>
      <h1 className={AUTH_HEADING}>{t.auth.signIn.heading}</h1>
      <p className={AUTH_SUBHEADING}>{t.auth.signIn.subheading}</p>

      <form
        onSubmit={(event) => void onSubmit(event)}
        noValidate
        className="mt-8"
        onChange={server.clear}
      >
        <ErrorBanner message={server.banner ?? handoffBanner} />

        <GoogleButton onCredential={onGoogle} />

        <TextField
          id="email"
          label={t.auth.fields.email}
          type="email"
          placeholder={t.auth.fields.emailPlaceholder}
          autoComplete="email"
          error={errors.email?.message ?? server.fieldError("email")}
          {...register("email")}
        />

        <div className="mt-[18px]">
          <PasswordField
            id="password"
            label={t.auth.fields.password}
            placeholder={t.auth.fields.passwordPlaceholder}
            autoComplete="current-password"
            // Watched rather than read on submit: the link has to carry what
            // is in the field at the moment it is clicked, which is before
            // any submit has happened.
            labelAction={<ForgotPasswordLink email={watch("email")} />}
            error={errors.password?.message ?? server.fieldError("password")}
            {...register("password")}
          />
        </div>

        <div className="mt-6">
          <SubmitButton pending={isSubmitting} pendingLabel={t.auth.signIn.pending}>
            {t.auth.signIn.submit}
          </SubmitButton>
        </div>
      </form>

      <p className={`mt-7 ${AUTH_ALT_LINE}`}>
        {t.auth.signIn.noAccount}{" "}
        <Link to={registerHref} className={AUTH_INLINE_LINK}>
          {t.auth.signIn.createAccount}
        </Link>
      </p>
    </>
  );
}
