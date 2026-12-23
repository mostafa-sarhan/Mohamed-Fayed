import type { Dictionary } from "../../i18n/types";
import { ApiError } from "../../lib/api";

/**
 * Turning a server refusal into what the form shows.
 *
 * Three rules shape everything here. The server is the source of truth, so
 * the client reacts to its codes rather than guessing from the status alone.
 * The server's own message strings never reach the screen: they are written
 * for a developer reading a log, they can change without warning, and a
 * message that leaked whether an email exists would undo work the API does on
 * purpose. And the wording is looked up at the moment it is drawn, from the
 * dictionary passed in — which is what lets an error already on screen change
 * language under someone who presses the language button while reading it.
 */

export type AuthFieldName = "name" | "email" | "password";

export type AuthFormError = {
  /** Banner text for the role="alert" region, or null for none. */
  banner: string | null;
  /**
   * Field name to message. An empty string marks the field invalid without a
   * message of its own, which is how "invalid email or password" paints both
   * fields while the banner does the talking.
   */
  fields: Partial<Record<AuthFieldName, string>>;
  /** Whether to offer the "Sign in instead" link under the email field. */
  offerSignIn: boolean;
};

function isFieldName(path: string): path is AuthFieldName {
  return path === "name" || path === "email" || path === "password";
}

function blank(): AuthFormError {
  return { banner: null, fields: {}, offerSignIn: false };
}

/**
 * Maps a failed request to the form's error state.
 *
 * Anything unrecognised — a 403 from the origin check, a 500, a request that
 * never arrived — becomes the generic banner. Saying "something went wrong"
 * to someone who cannot act on the detail is more use than a code they would
 * have to look up, and it keeps internals off the screen.
 */
export function describeAuthError(error: unknown, t: Dictionary): AuthFormError {
  const e = t.errors;

  const banners: Record<string, string> = {
    INVALID_CREDENTIALS: e.banners.invalidCredentials,
    REGISTRATION_CLOSED: e.banners.registrationClosed,
    ACCOUNT_SUSPENDED: e.banners.accountSuspended,
    RATE_LIMITED: e.banners.rateLimited,
    /**
     * Deliberately vague, because the server is too: expired, forged, meant
     * for another app, an unverified address or the owner's account all
     * arrive as this one code. Pointing at the email form gives a way forward
     * that does not depend on guessing which it was.
     */
    GOOGLE_TOKEN_INVALID: e.banners.googleTokenInvalid,
  };

  if (!(error instanceof ApiError)) {
    return { ...blank(), banner: e.generic };
  }

  if (error.code === "EMAIL_TAKEN") {
    return { banner: null, fields: { email: e.emailTaken }, offerSignIn: true };
  }

  if (error.code === "INVALID_CREDENTIALS") {
    // Both fields painted, neither blamed: the server will not say which was
    // wrong, and nor should the form.
    return {
      banner: banners["INVALID_CREDENTIALS"] ?? e.generic,
      fields: { email: "", password: "" },
      offerSignIn: false,
    };
  }

  if (error.code === "VALIDATION_FAILED") {
    const fields: Partial<Record<AuthFieldName, string>> = {};

    for (const issue of error.issues ?? []) {
      // The server joins nested paths with "."; these bodies are flat, so the
      // first segment is the field.
      const field = issue.path.split(".")[0] ?? "";
      if (isFieldName(field) && !(field in fields)) fields[field] = e.fields[field];
    }

    // A 422 that names nothing the form can show — an unknown key, say —
    // would otherwise fail silently.
    return Object.keys(fields).length > 0
      ? { banner: null, fields, offerSignIn: false }
      : { ...blank(), banner: e.generic };
  }

  const banner = banners[error.code];
  return { ...blank(), banner: banner ?? e.generic };
}
