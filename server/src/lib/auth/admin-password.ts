/**
 * The rules the owner's password has to meet, enforced where it counts.
 *
 * The browser checks these too, as the page is typed, and that check is the
 * one the owner sees. This one is the one that matters: a form check is a
 * courtesy to the person filling it in, not a rule, and anything that can be
 * skipped by sending the request directly is not protecting the account.
 *
 * "Not your email or name" is a narrow rule and deliberately so. It is not a
 * dictionary or a strength meter — it bans the obvious choice for this
 * particular account, the one anybody who has seen the site could guess
 * first, and nothing else.
 */
import { ZodError, z } from "zod";

/** Parts of a name worth banning. "a" and "of" would ban everything. */
const MIN_WORD_LENGTH = 3;

/**
 * The words a password must not contain, from what the server actually knows
 * about the account: the address it belongs to and the name on it.
 */
function forbiddenWords(account: { email: string; name: string | null }): string[] {
  const localPart = account.email.split("@")[0] ?? "";

  return [account.email, localPart, ...(account.name ?? "").split(/\s+/)]
    .map((word) => word.trim().toLowerCase())
    .filter((word) => word.length >= MIN_WORD_LENGTH);
}

/** True when the password says nothing about whose account it opens. */
export function isImpersonal(
  password: string,
  account: { email: string; name: string | null },
): boolean {
  const lowered = password.toLowerCase();
  return !forbiddenWords(account).some((word) => lowered.includes(word));
}

export const PERSONAL_PASSWORD_MESSAGE = "Do not use your name or email address.";
export const REUSED_PASSWORD_MESSAGE = "Choose a password you are not already using.";

/**
 * Refused the same way Zod's own failures are refused.
 *
 * These checks cannot live in the schema — they need the account behind the
 * request, which the schema has no way to read — but to the page they are the
 * same kind of thing as "too short": a rule about one field, which it should
 * be able to show under that field. Throwing a `ZodError` means the existing
 * handler turns it into the same 422 with the same `issues` shape, so the
 * client needs no second code path for rules that happen to be checked later.
 */
export function passwordRejected(field: string, message: string): ZodError {
  return new ZodError([
    { code: "custom", path: [field], message, input: undefined } as never,
  ]);
}

/** Throws unless this password may be used on this account. */
export function assertUsablePassword(
  field: string,
  password: string,
  account: { email: string; name: string | null },
): void {
  if (!isImpersonal(password, account)) {
    throw passwordRejected(field, PERSONAL_PASSWORD_MESSAGE);
  }
}

/** Kept so the schema's own length rules and these stay in one place. */
export const adminPasswordLength = z
  .string()
  .min(12, "Use at least 12 characters.")
  .max(128, "Use at most 128 characters.");
