import { ApiError } from "../../lib/api";
import { longDate } from "../../lib/relative-time";
import { describeAuthError } from "./auth-errors";
import { retryAtFrom } from "./devices.api";

/**
 * What the device pages say when something is refused.
 *
 * Same rule as the sign-in forms: the wording is the client's, keyed by the
 * server's code, and the server's own message never reaches the screen.
 * Everything this file does not recognise falls through to the shared mapping,
 * so rate limits, outages and 500s read the same here as everywhere else.
 */

export const CHALLENGE_EXPIRED_MESSAGE = "That took too long. Please sign in again.";

const WHATSAPP_HELP = "Message us on WhatsApp if you need help.";

/** "You can change devices again on 28 December 2026." */
export function cooldownMessage(retryAt: Date | null): string {
  return retryAt
    ? `You can change devices again on ${longDate(retryAt)}. ${WHATSAPP_HELP}`
    : `You can change devices again in a few days. ${WHATSAPP_HELP}`;
}

const BANNERS: Record<string, string> = {
  // Signing out the browser you are holding is what the sign-out button is
  // for, and it costs no cooldown.
  USE_LOGOUT: "Use the sign-out button to end the session on this device.",
  DEVICE_NOT_FOUND: "That device is already signed out.",
};

/** True when the challenge is spent and the only way on is to sign in again. */
export function isChallengeExpired(error: unknown): boolean {
  return error instanceof ApiError && error.code === "CHALLENGE_EXPIRED";
}

export function describeDeviceError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "DEVICE_COOLDOWN") return cooldownMessage(retryAtFrom(error));
    const banner = BANNERS[error.code];
    if (banner) return banner;
  }

  return describeAuthError(error).banner ?? "Something went wrong. Please try again.";
}
