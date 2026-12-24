import { ApiError, apiRequest } from "../../lib/api";
import type { User } from "./auth.types";

/**
 * Confirming an address and resetting a password.
 *
 * The first four answer with a small object rather than a user: none of them
 * signs anybody in. `/verify-email` adds the address it confirmed, so the page can
 * name it without a session to read it from.
 */

export type OkResponse = { ok: true };
export type VerifiedResponse = { ok: true; email: string };

export function postForgotPassword(email: string): Promise<OkResponse> {
  return apiRequest<OkResponse>("/auth/forgot-password", { method: "POST", body: { email } });
}

export function postResetPassword(token: string, password: string): Promise<OkResponse> {
  return apiRequest<OkResponse>("/auth/reset-password", {
    method: "POST",
    body: { token, password },
  });
}

export function postVerifyEmail(token: string): Promise<VerifiedResponse> {
  return apiRequest<VerifiedResponse>("/auth/verify-email", { method: "POST", body: { token } });
}

export function postResendVerification(): Promise<OkResponse> {
  return apiRequest<OkResponse>("/auth/resend-verification", { method: "POST" });
}

/** Corrects an address nobody has confirmed yet, and writes to the new one. */
export function postChangeEmail(email: string, password: string): Promise<User> {
  return apiRequest<User>("/auth/change-email", { method: "POST", body: { email, password } });
}

export function isWrongPassword(error: unknown): boolean {
  return error instanceof ApiError && error.code === "WRONG_PASSWORD";
}

export function isAlreadyConfirmed(error: unknown): boolean {
  return error instanceof ApiError && error.code === "EMAIL_ALREADY_CONFIRMED";
}

/**
 * True when the link cannot be used.
 *
 * The server gives one code for forged, expired, already used and issued for
 * the other purpose, on purpose — so there is one state to show, and the page
 * does not have to guess which of the four it was. "This link has expired" is
 * the honest reading of all of them from the person's side: whatever happened,
 * the way forward is a new link.
 */
export function isTokenInvalid(error: unknown): boolean {
  return error instanceof ApiError && error.code === "TOKEN_INVALID";
}

export function isRateLimited(error: unknown): boolean {
  return error instanceof ApiError && error.code === "RATE_LIMITED";
}
