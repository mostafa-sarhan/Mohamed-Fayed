/**
 * Turning the owner's refusals into what the page says.
 *
 * Same two rules as the students' side: react to the server's codes rather
 * than guessing from the status, and never put the server's own message on
 * screen. There is a third rule here that matters more than either.
 *
 * **The sign-in door gives one answer for every failure.** A wrong password,
 * an address that is not the owner's, a student's account, unfinished setup,
 * a wrong code, a dead challenge, five failures and a challenge presented from
 * another browser all arrive as `INVALID_CREDENTIALS`, with the same status
 * and similar timing. That is deliberate, and the page must not undo it by
 * guessing which one it was. What the wording can safely do is name the thing
 * the person just typed — on the code step the only field is the code — so the
 * message is useful without being a hint.
 */
import { ApiError } from "../../lib/http";

export const GENERIC_ERROR = "Something went wrong. Please try again.";
export const OFFLINE_ERROR = "Can't reach the server. Check your connection and try again.";
export const RATE_LIMITED_ERROR = "Too many attempts. Try again in a few minutes.";

/** Which field the owner was looking at, so the wording can name it. */
export type AdminStep = "password" | "code" | "recoveryCode";

const REFUSED: Record<AdminStep, string> = {
  password: "Check your email and password and try again.",
  code: "That code didn’t match. Try the current one.",
  recoveryCode: "That code isn’t valid or was already used.",
};

export function isApiCode(thrown: unknown, code: string): boolean {
  return thrown instanceof ApiError && thrown.code === code;
}

/** The setup link is spent, expired, forged or for something else. */
export function isTokenInvalid(thrown: unknown): boolean {
  return isApiCode(thrown, "TOKEN_INVALID");
}

/**
 * What to show for a failed call on the owner's door.
 *
 * Anything unrecognised — a 403 from the origin check, a 500, a request that
 * never left — gets the generic line. Being vague about a surprise is better
 * than being specific and wrong.
 */
/**
 * Was this refusal about what the person typed?
 *
 * Only a refusal of the credentials themselves is. A 500, a 403 from the
 * origin check, a request that never left the machine — none of those say
 * anything about the email or the password, and marking those fields red
 * would send the owner to check something that is very probably correct
 * while the real trouble is somewhere they cannot see.
 */
export function isAboutTheFields(thrown: unknown): boolean {
  if (!(thrown instanceof ApiError)) return false;
  if (thrown.isUnreachable) return false;

  return (
    thrown.code === "INVALID_CREDENTIALS" ||
    thrown.code === "INVALID_CODE" ||
    thrown.code === "VALIDATION_FAILED"
  );
}

export function describeAdminError(thrown: unknown, step: AdminStep): string {
  if (!(thrown instanceof ApiError)) return GENERIC_ERROR;

  if (thrown.isUnreachable) return OFFLINE_ERROR;

  switch (thrown.code) {
    case "INVALID_CREDENTIALS":
    case "INVALID_CODE":
      return REFUSED[step];
    case "RATE_LIMITED":
      return RATE_LIMITED_ERROR;
    case "VALIDATION_FAILED":
      // The forms check the same rules before sending, so reaching this means
      // the two are out of step rather than that the person did anything
      // wrong. The field's own wording is the useful half; this is the rest.
      return "Check what you typed and try again.";
    default:
      return GENERIC_ERROR;
  }
}
