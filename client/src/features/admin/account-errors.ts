import { ApiError } from "../../lib/http";
import { GENERIC_ERROR, OFFLINE_ERROR } from "./admin-errors";

/**
 * What the Account page says when a credential change is refused.
 *
 * The door's rule — one answer for every failure — does not apply here, and
 * the reason it does not is worth being clear about. At the door, telling a
 * wrong password apart from a wrong code would tell a stranger which half
 * they had right. Behind the door the caller is already signed in as the
 * owner; they know the password, they are holding the phone, and being told
 * "the code didn't work" rather than "something went wrong" is the difference
 * between waiting thirty seconds and re-typing everything.
 *
 * So these are specific, and each says what to do next.
 */

export const CODE_REFUSED =
  "That code didn’t work. Each code works once, so wait for the next one.";

export const PASSWORD_REFUSED = "That isn’t your current password.";

/** What a dialog should do about a refusal, beyond showing the words. */
export type AccountFailure = {
  message: string;
  /** Clear the code field and put the keyboard back in it. */
  clearCode: boolean;
  /** Mark the current-password field as the thing that was wrong. */
  badPassword: boolean;
  /** The session is gone; `retryAt` is when the account unlocks. */
  lockedUntil: Date | null;
};

function failure(overrides: Partial<AccountFailure> & { message: string }): AccountFailure {
  return { clearCode: false, badPassword: false, lockedUntil: null, ...overrides };
}

/** The ISO time a CODE_LOCKED refusal carries, if it carries a usable one. */
function retryAt(error: ApiError): Date | null {
  const raw = error.details["retryAt"];
  if (typeof raw !== "string") return null;

  const when = new Date(raw);
  return Number.isNaN(when.getTime()) ? null : when;
}

export function describeAccountError(thrown: unknown): AccountFailure {
  if (!(thrown instanceof ApiError)) return failure({ message: GENERIC_ERROR });
  if (thrown.isUnreachable) return failure({ message: OFFLINE_ERROR });

  switch (thrown.code) {
    case "INVALID_CODE":
      return failure({ message: CODE_REFUSED, clearCode: true });

    /**
     * Inside a dialog this can only be the current password: the code has
     * its own refusal and the session its own. The code is cleared with it —
     * the server checks the code first, so by the time the password is
     * found wanting the code has already been spent, and leaving six stale
     * digits in the field invites a second attempt that cannot possibly work.
     */
    case "INVALID_CREDENTIALS":
      return failure({ message: PASSWORD_REFUSED, clearCode: true, badPassword: true });

    case "CODE_LOCKED":
      return failure({
        message: "Too many wrong codes.",
        lockedUntil: retryAt(thrown) ?? new Date(Date.now() + 15 * 60 * 1000),
      });

    case "NO_PENDING_TOTP":
      return failure({ message: "That move was started somewhere else. Start again." });

    case "CANNOT_REVOKE_CURRENT":
      return failure({ message: "Use Sign out to end the session you are in." });

    case "RATE_LIMITED":
      return failure({ message: "Too many attempts. Try again in a few minutes." });

    case "VALIDATION_FAILED":
      return failure({ message: "Check what you typed and try again." });

    /**
     * The student routes. These are the refusals the owner can act on, and
     * each one says what to do rather than that something went wrong — a
     * generic failure on a payment screen leaves them wondering whether the
     * money was taken.
     */
    case "REFERENCE_USED":
      return failure({
        message:
          "That InstaPay reference has already been recorded. Check the number, or find the payment it belongs to.",
      });

    case "NO_COURSE":
      return failure({ message: "There is no course to give access to yet." });

    default:
      return failure({ message: GENERIC_ERROR });
  }
}

/**
 * "Too many wrong codes, so you were signed out. Try again after 14:32."
 *
 * In the browser's own time zone, because the only person reading it is
 * sitting in one, and a UTC timestamp on a lock screen is a small puzzle at
 * the worst moment to be given one.
 */
export function codeLockMessage(until: Date): string {
  const time = until.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return `Too many wrong codes, so you were signed out. Try again after ${time}.`;
}
