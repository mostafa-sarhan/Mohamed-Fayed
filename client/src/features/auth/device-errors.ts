import type { Dictionary } from "../../i18n/types";
import { ApiError } from "../../lib/api";
import { longDate } from "../../lib/relative-time";
import { describeAuthError } from "./auth-errors";
import { retryAtFrom } from "./devices.api";

/**
 * What the device pages say when something is refused.
 *
 * Same rules as the sign-in forms: the wording is the client's, keyed by the
 * server's code, looked up at render time so it follows a language switch,
 * and the server's own message never reaches the screen. Everything this file
 * does not recognise falls through to the shared mapping, so rate limits,
 * outages and 500s read the same here as everywhere else.
 */

/** "You can change devices again on 28 December 2026." */
export function cooldownMessage(retryAt: Date | null, t: Dictionary, locale: string): string {
  const d = t.errors.devices;
  return retryAt ? d.cooldownOn(longDate(retryAt, locale)) : d.cooldownSoon;
}

/**
 * True when this is the refusal that has a way out worth offering.
 *
 * Someone who has run out of device changes cannot fix it himself and cannot
 * wait, because the thing he cannot reach is a course he paid for. A sentence
 * saying "message us on WhatsApp" with nothing to press is a dead end; the
 * banner puts the real link beside it instead, so the caller has to know
 * which refusal this is.
 */
export function isDeviceCooldown(error: unknown): boolean {
  return error instanceof ApiError && error.code === "DEVICE_COOLDOWN";
}

/** True when the challenge is spent and the only way on is to sign in again. */
export function isChallengeExpired(error: unknown): boolean {
  return error instanceof ApiError && error.code === "CHALLENGE_EXPIRED";
}

export function describeDeviceError(error: unknown, t: Dictionary, locale: string): string {
  if (error instanceof ApiError) {
    if (error.code === "DEVICE_COOLDOWN") return cooldownMessage(retryAtFrom(error), t, locale);

    const banners: Record<string, string> = {
      // Signing out the browser you are holding is what the sign-out button
      // is for, and it costs no cooldown.
      USE_LOGOUT: t.errors.devices.useLogout,
      DEVICE_NOT_FOUND: t.errors.devices.notFound,
    };

    const banner = banners[error.code];
    if (banner) return banner;
  }

  return describeAuthError(error, t).banner ?? t.errors.generic;
}
