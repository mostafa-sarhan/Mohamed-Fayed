import { z } from "zod";
import { secondFactorCode } from "./setup.schema.js";

const newPassword = z
  .string()
  .min(12, "Use at least 12 characters.")
  .max(128, "Use at most 128 characters.");

const currentPassword = z.string().min(1, "Enter your current password.").max(128);

/**
 * Every action here carries a code.
 *
 * A session is proof of who was at the keyboard when it was made, not of who
 * is there now — and these actions are the ones that decide who can sign in
 * tomorrow. Asking for the authenticator app again turns a borrowed laptop
 * with an open tab back into something that cannot change the locks.
 */
export const changePasswordSchema = z.strictObject({
  currentPassword,
  newPassword,
  code: secondFactorCode,
});

export const regenerateRecoveryCodesSchema = z.strictObject({ code: secondFactorCode });

/** Moving to a new phone asks for the password as well as a code. */
export const startTotpRotationSchema = z.strictObject({
  password: currentPassword,
  code: secondFactorCode,
});

export const confirmTotpRotationSchema = z.strictObject({ code: secondFactorCode });

export const sessionIdSchema = z.strictObject({ id: z.string().min(1).max(64) });

export type SessionIdParams = z.infer<typeof sessionIdSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type RegenerateRecoveryCodesInput = z.infer<typeof regenerateRecoveryCodesSchema>;
export type StartTotpRotationInput = z.infer<typeof startTotpRotationSchema>;
export type ConfirmTotpRotationInput = z.infer<typeof confirmTotpRotationSchema>;
