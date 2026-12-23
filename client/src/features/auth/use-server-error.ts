import { useCallback, useMemo, useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { describeAuthError, type AuthFieldName } from "./auth-errors";

/**
 * Holds what the server said about the last submit.
 *
 * What is kept in state is the error itself, not the sentence it turns into.
 * The wording is worked out again on every render, from the dictionary of the
 * language being read — so someone who presses the language button while a
 * red banner is on screen sees that banner change language with the rest of
 * the page, rather than an Arabic form explaining itself in English.
 *
 * Kept outside react-hook-form on purpose. Its errors are one message per
 * field, and the server's answers do not always fit that: "invalid email or
 * password" marks two fields while explaining itself once in a banner, and
 * "email already exists" carries a link out of the problem.
 */
export function useServerError() {
  const { t } = useI18n();
  const [thrown, setThrown] = useState<unknown>(null);

  const error = useMemo(
    () => (thrown === null ? null : describeAuthError(thrown, t)),
    [thrown, t],
  );

  const capture = useCallback((value: unknown) => {
    // null would read as "no error"; a refusal that arrived as null is still
    // a refusal, and the generic banner is the right answer for it.
    setThrown(value ?? new Error("Request failed"));
  }, []);

  const clear = useCallback(() => {
    setThrown(null);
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
