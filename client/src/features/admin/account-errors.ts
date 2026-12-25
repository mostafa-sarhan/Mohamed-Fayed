import { ApiError } from "../../lib/http";
import type { AdminDictionary } from "../../i18n/types";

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
 * So these are specific, and each says what to do next — in whichever
 * language the page is being read in, which is why the wording arrives as an
 * argument rather than living here.
 */

/** The wording, in whichever language the page is being read in. */
type ErrorWords = AdminDictionary["admin"]["errors"];

/** What a dialog should do about a refusal, beyond showing the words. */
export type AccountFailure = {
  message: string;
  /** Clear the code field and put the keyboard back in it. */
  clearCode: boolean;
  /** The pending secret is gone or stale: go back and scan a new one. */
  restart: boolean;
  /** Mark the current-password field as the thing that was wrong. */
  badPassword: boolean;
  /** The session is gone; `retryAt` is when the account unlocks. */
  lockedUntil: Date | null;
  /**
   * A message the server attached to one named field.
   *
   * The forms check the same rules before sending, so this is usually empty
   * — but two of the server's password rules cannot be checked here at all.
   * "Not the one you are already using" needs the stored hash, and the name
   * the account is really under is the server's to know. When one of those
   * refuses, the sentence belongs under the field it is about, not in a
   * banner that says to check what you typed.
   */
  fieldMessages: Partial<Record<"password" | "newPassword", string>>;
};

function failure(overrides: Partial<AccountFailure> & { message: string }): AccountFailure {
  return {
    clearCode: false,
    restart: false,
    badPassword: false,
    lockedUntil: null,
    fieldMessages: {},
    ...overrides,
  };
}

/** The password fields the server may answer about, and nothing else. */
const PASSWORD_FIELDS = new Set(["password", "newPassword"]);

function passwordIssues(thrown: unknown): AccountFailure["fieldMessages"] {
  if (!(thrown instanceof ApiError)) return {};

  const found: AccountFailure["fieldMessages"] = {};
  for (const issue of thrown.issues ?? []) {
    const field = issue.path.split(".")[0] ?? "";
    if (PASSWORD_FIELDS.has(field) && !(field in found)) {
      found[field as "password" | "newPassword"] = issue.message;
    }
  }
  return found;
}

/** The ISO time a CODE_LOCKED refusal carries, if it carries a usable one. */
function retryAt(error: ApiError): Date | null {
  const raw = error.details["retryAt"];
  if (typeof raw !== "string") return null;

  const when = new Date(raw);
  return Number.isNaN(when.getTime()) ? null : when;
}

export function describeAccountError(thrown: unknown, words: ErrorWords): AccountFailure {
  if (!(thrown instanceof ApiError)) return failure({ message: words.generic });
  if (thrown.isUnreachable) return failure({ message: words.offline });

  switch (thrown.code) {
    case "INVALID_CODE":
      return failure({ message: words.account.codeRefused, clearCode: true });

    /**
     * Inside a dialog this can only be the current password: the code has
     * its own refusal and the session its own. The code is cleared with it —
     * the server checks the code first, so by the time the password is
     * found wanting the code has already been spent, and leaving six stale
     * digits in the field invites a second attempt that cannot possibly work.
     */
    case "INVALID_CREDENTIALS":
      return failure({
        message: words.account.passwordRefused,
        clearCode: true,
        badPassword: true,
      });

    case "CODE_LOCKED":
      return failure({
        message: words.account.codeLocked,
        lockedUntil: retryAt(thrown) ?? new Date(Date.now() + 15 * 60 * 1000),
      });

    case "NO_PENDING_TOTP":
      // Either it was started somewhere else, or the QR code has been on
      // screen long enough to go stale. Both mean the same thing to do.
      return failure({
        message: words.account.noPendingTotp,
        restart: true,
      });

    case "CANNOT_REVOKE_CURRENT":
      return failure({ message: words.account.cannotRevokeCurrent });

    case "RATE_LIMITED":
      return failure({ message: words.rateLimited });

    case "VALIDATION_FAILED": {
      // A rule the browser could not have checked gets its sentence put
      // under the field it belongs to; anything else keeps the old line.
      const fieldMessages = passwordIssues(thrown);
      return Object.keys(fieldMessages).length > 0
        ? failure({ message: "", fieldMessages })
        : failure({ message: words.validation });
    }

    /**
     * The student routes. These are the refusals the owner can act on, and
     * each one says what to do rather than that something went wrong — a
     * generic failure on a payment screen leaves them wondering whether the
     * money was taken.
     */
    case "REFERENCE_USED":
      return failure({ message: words.account.referenceUsed });

    case "NO_COURSE":
      return failure({ message: words.account.noCourse });

    default:
      return failure({ message: words.generic });
  }
}

/**
 * "Too many wrong codes, so you were signed out. Try again after 14:32."
 *
 * The clock is read in the browser's own time zone, because the only person
 * reading it is sitting in one, and a UTC timestamp on a lock screen is a
 * small puzzle at the worst moment to be given one. The digits come from
 * `locale`, which asks for Western ones in both languages.
 */
export function codeLockMessage(until: Date, words: ErrorWords, locale: string): string {
  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(until);

  return words.account.codeLockedUntil(time);
}
