import { z } from "zod";

/**
 * Shared by both link endpoints.
 *
 * A length check and nothing else, deliberately: the token means nothing until
 * it is hashed and looked up, and a schema that tried to describe its shape
 * would only be a second place to keep in step with `issueEmailToken`. The
 * ceiling stops a megabyte of nonsense reaching the hash function.
 */
const token = z.string().min(1, "This link is incomplete.").max(256);

/**
 * The same floor and ceiling as sign-up. Setting a password here is setting a
 * password, so the rule cannot be any softer than the one at the front door.
 */
const newPassword = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(128, "Use at most 128 characters.");

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address."));

export const verifyEmailSchema = z.strictObject({ token });
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

/**
 * Correcting an address nobody has confirmed yet.
 *
 * The password has no length rule: it is being checked, not chosen, and a
 * complaint about its length would only be a second way of saying "wrong".
 */
export const changeEmailSchema = z.strictObject({
  email,
  password: z.string().min(1, "Enter your password.").max(128),
});
export type ChangeEmailInput = z.infer<typeof changeEmailSchema>;

export const forgotPasswordSchema = z.strictObject({ email });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.strictObject({ token, password: newPassword });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
