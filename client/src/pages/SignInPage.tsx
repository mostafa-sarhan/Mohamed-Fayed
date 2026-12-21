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
import { signInSchema, type SignInValues } from "../features/auth/auth.schemas";
import { useAuth } from "../features/auth/useAuth";
import { useServerError } from "../features/auth/use-server-error";
import { safeNextPath } from "../lib/safe-next";
import { usePageTitle } from "../lib/use-page-title";

export function SignInPage() {
  usePageTitle("Sign in");

  const { signIn, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const server = useServerError();
  const { capture, clear } = server;

  // Arriving from "Sign in instead" on the sign-up page: the email is already
  // known, so do not make them type it twice.
  const prefilledEmail = params.get("email") ?? "";

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    // Nothing is wrong until the form is sent; after that, a field that was
    // flagged rechecks as it is typed so the message clears itself.
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: { email: prefilledEmail, password: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    server.clear();
    try {
      await signIn({ email: values.email.trim(), password: values.password });
      await navigate(safeNextPath(params.get("next")), { replace: true });
    } catch (error) {
      server.capture(error);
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
          capture(error);
        }
      })();
    },
    // capture and clear are stable; `server` itself is rebuilt each render.
    [signInWithGoogle, navigate, params, capture, clear],
  );

  const next = params.get("next");
  const registerHref = next ? `/register?next=${encodeURIComponent(next)}` : "/register";

  return (
    <>
      <h1 className={AUTH_HEADING}>Welcome back</h1>
      <p className={AUTH_SUBHEADING}>Sign in to continue your course.</p>

      <form
        onSubmit={(event) => void onSubmit(event)}
        noValidate
        className="mt-8"
        onChange={server.clear}
      >
        <ErrorBanner message={server.banner} />

        <GoogleButton onCredential={onGoogle} />

        <TextField
          id="email"
          label="Email"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          error={errors.email?.message ?? server.fieldError("email")}
          {...register("email")}
        />

        <div className="mt-[18px]">
          <PasswordField
            id="password"
            label="Password"
            placeholder="••••••••"
            autoComplete="current-password"
            error={errors.password?.message ?? server.fieldError("password")}
            {...register("password")}
          />
        </div>

        <div className="mt-6">
          <SubmitButton pending={isSubmitting} pendingLabel="Signing in…">
            Sign in
          </SubmitButton>
        </div>
      </form>

      <p className={`mt-7 ${AUTH_ALT_LINE}`}>
        New here?{" "}
        <Link to={registerHref} className={AUTH_INLINE_LINK}>
          Create an account
        </Link>
      </p>
    </>
  );
}
