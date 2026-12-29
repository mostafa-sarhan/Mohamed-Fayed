import { z } from "zod";
import type { Dictionary } from "../../i18n/types";

/**
 * The client's copy of the server's rules.
 *
 * It exists to answer quickly and in place, not to decide anything: the
 * server validates every request again and its answer wins. Keep these in
 * step with server/src/modules/auth/auth.schema.ts — when they drift, the
 * server returns 422 and the form falls back to its per-field wording.
 *
 * Each schema is built from the dictionary rather than carrying its messages,
 * so the same rule can complain in either language. The forms rebuild theirs
 * when the language changes and re-run validation, which is what lets a
 * message that is already on screen change language with the page.
 */

type Messages = Dictionary["auth"]["validation"];

function emailField(m: Messages) {
  return z.string().trim().min(1, m.emailRequired).pipe(z.email(m.emailInvalid));
}

export function signInSchema(m: Messages) {
  return z.object({
    email: emailField(m),
    /**
     * Required, and nothing more. Telling someone at sign-in that their
     * password is too short would confirm the length rule to anyone guessing,
     * and would be wrong anyway for an account made before the rule existed.
     * A password that does not match is simply wrong.
     */
    password: z.string().min(1, m.passwordRequired),
  });
}

/** An email and a password. A name is not asked for; see the server schema. */
export function signUpSchema(m: Messages) {
  return z.object({
    email: emailField(m),
    password: z.string().min(8, m.passwordTooShort).max(128, m.passwordTooLong),
  });
}

/** Just the address: the server decides whether anything is sent. */
export function forgotPasswordSchema(m: Messages) {
  return z.object({ email: emailField(m) });
}

export function resetPasswordSchema(m: Messages) {
  return z.object({
    /** The same floor and ceiling as sign-up — a password is a password. */
    password: z.string().min(8, m.passwordTooShort).max(128, m.passwordTooLong),
  });
}

export type SignInValues = z.input<ReturnType<typeof signInSchema>>;
export type SignUpValues = z.input<ReturnType<typeof signUpSchema>>;
export type ForgotPasswordValues = z.input<ReturnType<typeof forgotPasswordSchema>>;
export type ResetPasswordValues = z.input<ReturnType<typeof resetPasswordSchema>>;
