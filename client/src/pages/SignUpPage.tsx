import { zodResolver } from "@hookform/resolvers/zod";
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
import { useAuth } from "../features/auth/useAuth";
import { useServerError } from "../features/auth/use-server-error";
import { devicesFrom, isDeviceLimit } from "../features/auth/devices.api";
import { safeNextPath } from "../lib/safe-next";
import { usePageTitle } from "../lib/use-page-title";

export function SignUpPage() {
  usePageTitle("Create account");

  const { signUp, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const server = useServerError();
  const { capture, clear } = server;

  /**
   * Where to go once the server has accepted the credentials.
   *
   * A device limit is not a failed sign-in: the password was right and
   * the refusal came with both the list of devices and a challenge
   * cookie. The list travels in router state rather than the URL —
   * it is about the account, and it has no business in history or in a
   * shared link.
   */
  const afterCredentials = useCallback(
    async (error: unknown): Promise<void> => {
      if (!isDeviceLimit(error)) {
        capture(error);
        return;
      }
      await navigate("/devices", {
        replace: true,
        state: { devices: devicesFrom(error), next: safeNextPath(params.get("next")) },
      });
    },
    [capture, navigate, params],
  );

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<SignUpValues>({
    resolver: zodResolver(signUpSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: { name: "", email: "", password: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    clear();
    try {
      await signUp({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
      });
      await navigate(safeNextPath(params.get("next")), { replace: true });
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
          await navigate(safeNextPath(params.get("next")), { replace: true });
        } catch (error) {
          await afterCredentials(error);
        }
      })();
    },
    // clear is stable; `server` itself is rebuilt each render.
    [signInWithGoogle, navigate, params, clear, afterCredentials],
  );

  const next = params.get("next");

  function signInHref(withEmail: boolean): string {
    const query = new URLSearchParams();
    if (withEmail) {
      const email = getValues("email").trim();
      if (email) query.set("email", email);
    }
    if (next) query.set("next", next);
    const suffix = query.toString();
    return suffix ? `/login?${suffix}` : "/login";
  }

  return (
    <>
      <h1 className={AUTH_HEADING}>Create your account</h1>
      <p className={AUTH_SUBHEADING}>One account for the course, on up to two devices.</p>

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
          label="Full name"
          type="text"
          placeholder="Your name"
          autoComplete="name"
          error={errors.name?.message ?? server.fieldError("name")}
          {...register("name")}
        />

        <div className="mt-[18px]">
          <TextField
            id="email"
            label="Email"
            type="email"
            placeholder="you@example.com"
            autoComplete="email"
            error={errors.email?.message ?? server.fieldError("email")}
            errorAction={
              server.offerSignIn ? (
                <Link
                  to={signInHref(true)}
                  className="font-semibold text-ink underline underline-offset-2"
                >
                  Sign in instead
                </Link>
              ) : null
            }
            {...register("email")}
          />
        </div>

        <div className="mt-[18px]">
          <PasswordField
            id="password"
            label="Password"
            placeholder="At least 8 characters"
            autoComplete="new-password"
            hint="Use at least 8 characters."
            error={errors.password?.message ?? server.fieldError("password")}
            {...register("password")}
          />
        </div>

        <div className="mt-6">
          <SubmitButton pending={isSubmitting} pendingLabel="Creating account…">
            Create account
          </SubmitButton>
        </div>

        <p className="mt-4 text-center text-[12.5px] leading-[1.5] text-muted">
          By creating an account you agree to the{" "}
          <Link to="/terms" className="text-ink underline underline-offset-2">
            Terms
          </Link>{" "}
          and{" "}
          <Link to="/privacy" className="text-ink underline underline-offset-2">
            Privacy policy
          </Link>
          .
        </p>
      </form>

      <p className={`mt-6 ${AUTH_ALT_LINE}`}>
        Already have an account?{" "}
        <Link to={signInHref(false)} className={AUTH_INLINE_LINK}>
          Sign in
        </Link>
      </p>
    </>
  );
}
