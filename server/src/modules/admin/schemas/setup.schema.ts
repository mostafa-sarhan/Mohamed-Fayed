import { z } from "zod";

/**
 * The one-time setup link, as the client sends it back.
 *
 * Capped so a megabyte of nonsense is refused before it reaches a hash.
 */
const token = z.string().min(1, "This link is no longer valid.").max(256);

/**
 * Twelve, where a student's password needs eight.
 *
 * This one password opens the dashboard. It is typed rarely, by one person,
 * who can keep it in a password manager — so the usual argument for keeping a
 * minimum low (that it is a barrier to people who will otherwise give up on
 * signing up) does not apply.
 */
const adminPassword = z
  .string()
  .min(12, "Use at least 12 characters.")
  .max(128, "Use at most 128 characters.");

/**
 * Six digits, or a recovery code. Trimmed and lower-cased so a code copied
 * with a trailing space, or typed in capitals, still works.
 */
export const secondFactorCode = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Enter the code from your authenticator app.")
  .max(64);

export const setupCheckSchema = z.strictObject({ token });

export const setupPasswordSchema = z.strictObject({ token, password: adminPassword });

export const setupTotpStartSchema = z.strictObject({ token });

export const setupTotpConfirmSchema = z.strictObject({ token, code: secondFactorCode });

export type SetupCheckInput = z.infer<typeof setupCheckSchema>;
export type SetupPasswordInput = z.infer<typeof setupPasswordSchema>;
export type SetupTotpStartInput = z.infer<typeof setupTotpStartSchema>;
export type SetupTotpConfirmInput = z.infer<typeof setupTotpConfirmSchema>;
