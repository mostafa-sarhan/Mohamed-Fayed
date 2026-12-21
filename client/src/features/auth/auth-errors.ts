import { ApiError } from "../../lib/api";

/**
 * Turning a server refusal into what the form shows.
 *
 * Two rules shape everything here. The server is the source of truth, so the
 * client reacts to its codes rather than guessing from the status alone. And
 * the server's own message strings never reach the screen: they are written
 * for a developer reading a log, they can change without warning, and a
 * message that leaks whether an email exists would undo work the API does on
 * purpose. The wording below is the client's, keyed by code.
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

const GENERIC_BANNER = "Something went wrong. Please try again.";

const BANNERS: Record<string, string> = {
  INVALID_CREDENTIALS: "Invalid email or password. Check them and try again.",
  REGISTRATION_CLOSED: "Sign-up is closed right now.",
  ACCOUNT_SUSPENDED: "This account is suspended. Contact us on WhatsApp.",
  RATE_LIMITED: "Too many attempts. Try again in a few minutes.",
  /**
   * Deliberately vague, because the server is too: expired, forged, meant for
   * another app, an unverified address or the owner's account all arrive as
   * this one code. Pointing at the email form gives a way forward that does
   * not depend on guessing which it was.
   */
  GOOGLE_TOKEN_INVALID: "Google sign-in didn't work. Try again or use your email.",
};

export const EMAIL_TAKEN_MESSAGE = "An account with this email already exists.";

/**
 * What a field is told when the server rejects it but the client's own copy of
 * the rules let it through — the two being out of step, or a request that
 * never went through the form. These mirror the server's schema; the server's
 * wording for the same rule is deliberately not reused.
 */
const FIELD_MESSAGES: Record<AuthFieldName, string> = {
  name: "Use between 2 and 80 characters.",
  email: "Enter a valid email address.",
  password: "Use between 8 and 128 characters.",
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
 * never arrived — becomes the generic banner. Saying "something went wrong" to
 * someone who cannot act on the detail is more use than a code they would have
 * to look up, and it keeps internals off the screen.
 */
export function describeAuthError(error: unknown): AuthFormError {
  if (!(error instanceof ApiError)) {
    return { ...blank(), banner: GENERIC_BANNER };
  }

  if (error.code === "EMAIL_TAKEN") {
    return { banner: null, fields: { email: EMAIL_TAKEN_MESSAGE }, offerSignIn: true };
  }

  if (error.code === "INVALID_CREDENTIALS") {
    // Both fields painted, neither blamed: the server will not say which was
    // wrong, and nor should the form.
    return {
      banner: BANNERS["INVALID_CREDENTIALS"] ?? GENERIC_BANNER,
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
      if (isFieldName(field) && !(field in fields)) fields[field] = FIELD_MESSAGES[field];
    }

    // A 422 that names nothing the form can show — an unknown key, say —
    // would otherwise fail silently.
    return Object.keys(fields).length > 0
      ? { banner: null, fields, offerSignIn: false }
      : { ...blank(), banner: GENERIC_BANNER };
  }

  const banner = BANNERS[error.code];
  return { ...blank(), banner: banner ?? GENERIC_BANNER };
}
