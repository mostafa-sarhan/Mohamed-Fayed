import { BRAND_NAME } from "../../components/layout/nav-links";

/**
 * The two rules shown under the owner's new password, as the design has them.
 *
 * The server is the one that enforces a length, and it asks for twelve rather
 * than the students' eight: this is the account that can read every student's
 * details and change what the site says, and it is the one account an
 * attacker knows exists. These checks are the same rules said early, so the
 * answer arrives as the password is typed instead of after a round trip.
 *
 * "Not your email or name" is checked against what this page can actually
 * know. The setup link tells it the address; the name is the brand's, which
 * for this site is the owner's own — the seed creates the account under it.
 * It is a guard against the obvious choice, not a dictionary.
 *
 * **The server enforces all of this too**, in `lib/admin-password.ts`, and it
 * is the one that counts: a check that can be skipped by sending the request
 * directly is not protecting an account. This copy exists so the answer
 * arrives as the password is typed rather than after a round trip, and the
 * server's version knows two things this one cannot — the name the account is
 * really under, and whether the password is the one already in use. When one
 * of those refuses, the sentence comes back as a 422 naming the field and the
 * dialog shows it there.
 */
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

/** Parts of a name worth banning. "a" and "of" would ban everything. */
const MIN_WORD_LENGTH = 3;

function forbiddenWords(email: string): string[] {
  const localPart = email.split("@")[0] ?? "";

  return [email, localPart, ...BRAND_NAME.split(/\s+/)]
    .map((word) => word.trim().toLowerCase())
    .filter((word) => word.length >= MIN_WORD_LENGTH);
}

export function isLongEnough(password: string): boolean {
  return password.length >= MIN_PASSWORD_LENGTH;
}

/** True when the password says nothing about who the account belongs to. */
export function isImpersonal(password: string, email: string): boolean {
  if (password.length === 0) return false;

  const lowered = password.toLowerCase();
  return !forbiddenWords(email).some((word) => lowered.includes(word));
}
