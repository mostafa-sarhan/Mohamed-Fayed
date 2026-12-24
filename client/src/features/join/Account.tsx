import { useCallback, useImperativeHandle, useState, type Ref } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { ChangeEmail } from "../../components/auth/ChangeEmail";
import { Email } from "../../components/auth/Email";
import { ErrorBanner } from "../../components/auth/ErrorBanner";
import { GoogleButton } from "../../components/auth/GoogleButton";
import { PasswordField } from "../../components/auth/PasswordField";
import { TextField } from "../../components/auth/TextField";
import { useI18n } from "../../i18n/useI18n";
import { useLinks } from "../../routes/use-links";
import { signUpSchema, type SignUpValues } from "../auth/auth.schemas";
import type { User } from "../auth/auth.types";
import { devicesFrom, isDeviceLimit } from "../auth/devices.api";
import { useLocalisedResolver, useRevalidateOnLanguageChange } from "../auth/use-localised-form";
import { useAuth } from "../auth/useAuth";
import { useServerError } from "../auth/use-server-error";

/** What the pay button asks this section for. */
export type AccountHandle = {
  /** Whether what is typed could be an account, saying what is wrong if not. */
  check: () => Promise<boolean>;
  /**
   * Makes the account from what is typed, or says why the server would not
   * and answers null.
   */
  make: () => Promise<User | null>;
};

/**
 * Who is joining: a form for somebody with no account, one line for somebody
 * who has one.
 *
 * The two fields belong to the pay button's form through `form`, not by
 * sitting inside it, so Enter in either of them pays and Google's button and
 * the correction form are not forms inside a form.
 */
export function Account({ formId, handle }: { formId: string; handle: Ref<AccountHandle> }) {
  const { user } = useAuth();
  return user === null ? (
    <NewAccount formId={formId} handle={handle} />
  ) : (
    <SignedIn user={user} />
  );
}

function SignedIn({ user }: { user: User }) {
  const { t } = useI18n();
  const { signOut } = useAuth();
  const [correcting, setCorrecting] = useState(false);

  if (correcting) {
    return <ChangeEmail email={user.email} onClose={() => setCorrecting(false)} />;
  }

  return (
    <div className="jn-me">
      <span>
        {t.join.account.joiningAs} <Email>{user.email}</Email>
      </span>
      {/*
       * "Change" is two different things. An address nobody has confirmed may
       * simply be mistyped, so it is corrected and the account kept. A
       * confirmed one is right, so somebody pressing this wants a different
       * account, and signing out brings the form back.
       */}
      <button
        type="button"
        onClick={() => {
          if (user.emailVerified) void signOut();
          else setCorrecting(true);
        }}
      >
        {t.join.account.change}
      </button>
    </div>
  );
}

function NewAccount({ formId, handle }: { formId: string; handle: Ref<AccountHandle> }) {
  const { t } = useI18n();
  const { signUp, signInWithGoogle } = useAuth();
  const { to } = useLinks();
  const navigate = useNavigate();
  const { banner, fieldError, offerSignIn, capture, clear } = useServerError();

  const {
    register,
    handleSubmit,
    getValues,
    trigger,
    formState: { errors, isSubmitted },
  } = useForm<SignUpValues>({
    resolver: useLocalisedResolver<SignUpValues>(signUpSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: { email: "", password: "" },
  });
  useRevalidateOnLanguageChange(trigger, isSubmitted);

  const here = to("join");
  const signInHref = to("login", { next: here });

  /* A third device is not a failed sign-in: the devices page finishes it and
     comes back here. */
  const refuse = useCallback(
    async (error: unknown): Promise<void> => {
      if (!isDeviceLimit(error)) {
        capture(error);
        return;
      }
      await navigate(to("devices"), { state: { devices: devicesFrom(error), next: here } });
    },
    [capture, here, navigate, to],
  );

  useImperativeHandle(
    handle,
    () => ({
      check: () => {
        clear();
        // Submitted with nothing to do: it validates, marks the fields and
        // puts the cursor in the first one that is wrong.
        let sound = false;
        return handleSubmit(() => {
          sound = true;
        })().then(() => sound);
      },
      make: async () => {
        clear();
        let made: User | null = null;
        await handleSubmit(async (values) => {
          try {
            made = await signUp({ email: values.email.trim(), password: values.password });
          } catch (error) {
            await refuse(error);
          }
        })();
        return made;
      },
    }),
    [clear, handleSubmit, refuse, signUp],
  );

  const onGoogle = useCallback(
    (credential: string) => {
      clear();
      // Signed in, he stays here with only the payment left to do; the page
      // itself sends a student who already has the course on to it.
      void signInWithGoogle(credential).catch(refuse);
    },
    [clear, refuse, signInWithGoogle],
  );

  return (
    <div className="jn-new" onChange={clear}>
      <GoogleButton onCredential={onGoogle} />
      <ErrorBanner message={banner} />

      <div className="jn-fields">
        <TextField
          id="join-email"
          form={formId}
          label={t.auth.fields.email}
          placeholder={t.auth.fields.email}
          type="email"
          autoComplete="email"
          error={errors.email?.message ?? fieldError("email")}
          errorAction={
            offerSignIn ? (
              <Link
                to={to("login", { email: getValues("email").trim(), next: here })}
                className="font-semibold text-ink underline underline-offset-2"
              >
                {t.auth.signUp.signInInstead}
              </Link>
            ) : null
          }
          {...register("email")}
        />
        <PasswordField
          id="join-password"
          form={formId}
          label={t.auth.fields.password}
          placeholder={t.join.account.passwordPlaceholder}
          autoComplete="new-password"
          error={errors.password?.message ?? fieldError("password")}
          {...register("password")}
        />
      </div>

      <p className="jn-have">
        {t.join.account.haveAccount} <Link to={signInHref}>{t.join.account.signIn}</Link>
      </p>
    </div>
  );
}
