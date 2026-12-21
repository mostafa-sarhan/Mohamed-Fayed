import { z } from "zod";
import { secondFactorCode } from "./setup.schema.js";

const email = z.string().trim().toLowerCase().min(1).max(254).email("Enter a valid email address.");

/**
 * No minimum length here, unlike the setup form.
 *
 * A sign-in checks a password that already exists; refusing a short one early
 * would answer "that is not the owner's password" faster than a wrong-but-
 * long one, and the whole design of this endpoint is that every failure looks
 * the same.
 */
const password = z.string().min(1, "Enter your password.").max(128);

export const adminLoginSchema = z.strictObject({ email, password });

/**
 * One field, two kinds of value: six digits from the app, or a recovery code.
 *
 * A single field rather than `{ code }` or `{ recoveryCode }`, because which
 * one it is is decided by shape on the server. Two fields would let a client
 * choose which check it faces, and would need a rule about sending both.
 */
export const adminVerifySchema = z.strictObject({ code: secondFactorCode });

export type AdminLoginInput = z.infer<typeof adminLoginSchema>;
export type AdminVerifyInput = z.infer<typeof adminVerifySchema>;
