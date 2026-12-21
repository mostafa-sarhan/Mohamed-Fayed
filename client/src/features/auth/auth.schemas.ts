import { z } from "zod";

/**
 * The client's copy of the server's rules.
 *
 * It exists to answer quickly and in place, not to decide anything: the server
 * validates every request again and its answer wins. Keep these in step with
 * server/src/modules/auth/auth.schema.ts — when they drift, the server returns
 * 422 and the form falls back to its per-field wording.
 */

const email = z
  .string()
  .trim()
  .min(1, "Enter your email address.")
  .pipe(z.email("Enter a valid email address."));

export const signInSchema = z.object({
  email,
  /**
   * Required, and nothing more. Telling someone at sign-in that their password
   * is too short would confirm the length rule to anyone guessing, and would
   * be wrong anyway for an account made before the rule existed. A password
   * that does not match is simply wrong.
   */
  password: z.string().min(1, "Enter your password."),
});

export const signUpSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Use at least 2 characters.")
    .max(80, "Use at most 80 characters."),
  email,
  password: z
    .string()
    .min(8, "Use at least 8 characters.")
    .max(128, "Use at most 128 characters."),
});

export type SignInValues = z.input<typeof signInSchema>;
export type SignUpValues = z.input<typeof signUpSchema>;

/** Just the address: the server decides whether anything is sent. */
export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({
  /** The same floor and ceiling as sign-up — a password is a password. */
  password: z
    .string()
    .min(8, "Use at least 8 characters.")
    .max(128, "Use at most 128 characters."),
});

export type ForgotPasswordValues = z.input<typeof forgotPasswordSchema>;
export type ResetPasswordValues = z.input<typeof resetPasswordSchema>;
