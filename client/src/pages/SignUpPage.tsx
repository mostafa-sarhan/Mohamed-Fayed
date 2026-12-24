import { useCallback, useId } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AUTH_ALT_LINE,
  AUTH_HEADING,
  AUTH_INLINE_LINK,
  AUTH_SUBHEADING,
} from "../components/auth/auth-text";
import { AuthAction } from "../components/auth/AuthAction";
import { AuthSteps } from "../components/auth/AuthSteps";
import { ErrorBanner } from "../components/auth/ErrorBanner";
import { GoogleButton } from "../components/auth/GoogleButton";
import { GoogleOneTap } from "../components/auth/GoogleOneTap";
import { PasswordField } from "../components/auth/PasswordField";
import { TextField } from "../components/auth/TextField";
import { signUpSchema, type SignUpValues } from "../features/auth/auth.schemas";
import { afterSignIn } from "../features/auth/destinations";
import {
  useLocalisedResolver,
  useRevalidateOnLanguageChange,
} from "../features/auth/use-localised-form";
import { useAuth } from "../features/auth/useAuth";
import { useServerError } from "../features/auth/use-server-error";
import { devicesFrom, isDeviceLimit } from "../features/auth/devices.api";
import { useI18n } from "../i18n/useI18n";
import { localisedNext, pagePath } from "../routes/paths";
import { useLinks } from "../routes/use-links";
import { usePageTitle } from "../lib/use-page-title";

/**
 * Making an account: an email, a password, and that is the whole form.
 *
 * The name field is gone. Nothing the site shows a student ever prints it —
 * the account is an icon and an address, everywhere — so it was a required
 * field in front of the thing somebody came for, which only ever loses
 * people. An account that arrives through Google brings a name with it.
 */
export function SignUpPage() {
  const { t, lang } = useI18n();
  usePageTitle(t.auth.signUp.title);

  const { signUp, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const server = useServerError();
  const { capture, clear } = server;
  const { to } = useLinks();
  const oneTapId = useId();

  const next = params.get("next");

  /**
   * A device limit is not a failed sign-up: the account exists and the
   * password was right, and the refusal came with the list of devices and a
   * challenge cookie. The list travels in router state rather than the URL —
   * it is about the account, and it has no business in history or in a link
   * anyone might share.
   */
  const afterCredentials = useCallback(
    async (error: unknown): Promise<void> => {
      if (!isDeviceLimit(error)) {
        capture(error);
        return;
      }
      await navigate(to("devices"), {
        replace: true,
        state: { devices: devicesFrom(error), next: localisedNext(lang, next) },
      });
    },
    [capture, navigate, next, lang, to],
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
    defaultValues: { email: "", password: "" },
  });

  useRevalidateOnLanguageChange(trigger, isSubmitted);

  const onSubmit = handleSubmit(async (values) => {
    clear();
    try {
      await signUp({ email: values.email.trim(), password: values.password });
      /*
       * Always the confirm page, whatever `next` said.
       *
       * A brand new account has an address nobody has proved, and the one
       * thing that has to happen next is the link in the inbox. Following a
       * `next` here would drop somebody on a page that immediately asks them
       * to go back and confirm; the `next` is not lost, it is what the
       * confirm page carries on to once the address is proved.
       */
      await navigate(pagePath(lang, "confirmEmail"), {
        replace: true,
        state: { next },
      });
    } catch (error) {
      await afterCredentials(error);
    }
  });

  /**
   * Google's path ends somewhere else, and should.
   *
   * An account that arrives this way comes with an address Google has already
   * proved, so there is nothing to confirm and no waiting room to sit in:
   * `afterSignIn` sends them straight on.
   */
  const onGoogle = useCallback(
    (credential: string) => {
      clear();
      void (async () => {
        try {
          const user = await signInWithGoogle(credential);
          await navigate(afterSignIn({ user, lang, next }), { replace: true });
        } catch (error) {
          await afterCredentials(error);
        }
      })();
    },
    [signInWithGoogle, navigate, next, clear, afterCredentials, lang],
  );

  function signInHref(withEmail: boolean): string {
    return to("login", {
      email: withEmail ? getValues("email").trim() : null,
      next,
    });
  }

  return (
    <>
      <AuthSteps current="account" />

      <h1 className={AUTH_HEADING}>{t.auth.signUp.heading}</h1>
      <p className={AUTH_SUBHEADING}>{t.auth.signUp.subheading}</p>

      {/* Google first, as the design has it: it is one press against three
          fields, and the person who wants it should not have to read past the
          form to find it. */}
      <div className="mt-[26px]">
        <GoogleButton onCredential={onGoogle} />
      </div>
      <div id={oneTapId} className="flex justify-end" />
      <GoogleOneTap onCredential={onGoogle} parentId={oneTapId} />

      <form onSubmit={(event) => void onSubmit(event)} noValidate onChange={server.clear}>
        <ErrorBanner message={server.banner} />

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

        <div className="mt-[14px]">
          <PasswordField
            id="password"
            label={t.auth.fields.password}
            placeholder={t.auth.fields.passwordMinPlaceholder}
            autoComplete="new-password"
            error={errors.password?.message ?? server.fieldError("password")}
            {...register("password")}
          />
        </div>

        <AuthAction pending={isSubmitting} pendingLabel={t.auth.signUp.pending}>
          {t.auth.signUp.submit}
        </AuthAction>

        <p className="mt-4 text-center text-[12.5px] leading-[1.5] text-muted">
          {t.auth.signUp.termsLead}{" "}
          <LegalLink to={to("terms")}>{t.auth.signUp.terms}</LegalLink>{" "}
          {t.auth.signUp.termsAnd}{" "}
          <LegalLink to={to("privacy")}>{t.auth.signUp.privacy}</LegalLink>
          {t.auth.signUp.termsTail}
        </p>
      </form>

      <p className={`mt-[18px] ${AUTH_ALT_LINE}`}>
        {t.auth.signUp.haveAccount}{" "}
        <Link to={signInHref(false)} className={AUTH_INLINE_LINK}>
          {t.auth.signUp.signIn}
        </Link>
      </p>
    </>
  );
}

/**
 * The terms and the privacy policy, on the line that says what is being
 * agreed to.
 *
 * **A new tab, deliberately.** This line sits under a half-filled form, and
 * somebody who presses it is not leaving — they are checking one thing and
 * coming back. Navigating in place would unmount the form and lose the
 * address and password already typed, and the back button would bring them
 * to an empty one. A plain `<a target="_blank">` rather than a router link
 * for the same reason: a new tab is a new document, and the router has no
 * part in it.
 *
 * `rel="noreferrer noopener"`, as everywhere else that opens a tab here.
 */
function LegalLink({ to, children }: { to: string; children: string }) {
  return (
    <a
      href={to}
      target="_blank"
      rel="noreferrer noopener"
      className="font-medium text-ink underline underline-offset-2"
    >
      {children}
    </a>
  );
}
