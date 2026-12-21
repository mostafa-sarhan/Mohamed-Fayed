import { useCallback, useState } from "react";
import { describeAuthError, type AuthFieldName, type AuthFormError } from "./auth-errors";

/**
 * Holds what the server said about the last submit.
 *
 * Kept outside react-hook-form on purpose. Its errors are one message per
 * field, and the server's answers do not always fit that: "invalid email or
 * password" marks two fields while explaining itself once in a banner, and
 * "email already exists" carries a link out of the problem.
 */
export function useServerError() {
  const [error, setError] = useState<AuthFormError | null>(null);

  const capture = useCallback((thrown: unknown) => {
    setError(describeAuthError(thrown));
  }, []);

  const clear = useCallback(() => {
    setError(null);
  }, []);

  const fieldError = useCallback(
    (name: AuthFieldName): string | undefined => error?.fields[name],
    [error],
  );

  return {
    banner: error?.banner ?? null,
    offerSignIn: error?.offerSignIn ?? false,
    fieldError,
    capture,
    clear,
  };
}
