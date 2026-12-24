/**
 * What the dashboard says when a call is refused.
 *
 * Keyed by the server's own error code, never by its message: the server
 * answers in English and nobody should be reading it. The wording is the
 * page's, in the language the page is in.
 *
 * The door's three refusals are deliberately interchangeable. A wrong
 * password, an address that is not the owner's, a student's account,
 * unfinished setup, a dead challenge and a challenge from another browser all
 * arrive the same way, and the wording must not undo that by guessing which
 * one it was. What it can safely do is name the field the person was looking
 * at.
 */
export const errors = {
  generic: "Something went wrong. Please try again.",
  offline: "Can't reach the server. Check your connection and try again.",
  rateLimited: "Too many attempts. Try again in a few minutes.",
  validation: "Check what you typed and try again.",


  /**
   * Behind the door, where being specific is safe.
   *
   * At the door, telling a wrong password apart from a wrong code would tell
   * a stranger which half they had right. Here the caller is already signed
   * in as the owner — they know the password and they are holding the phone
   * — and "the code didn't work" rather than "something went wrong" is the
   * difference between waiting thirty seconds and re-typing everything.
   */
  account: {
    codeRefused: "That code didn\u2019t work. Each code works once, so wait for the next one.",
    passwordRefused: "That isn\u2019t your current password.",
    codeLocked: "Too many wrong codes.",
    /** "Too many wrong codes, so you were signed out. Try again after 14:32." */
    codeLockedUntil: (time: string) =>
      `Too many wrong codes, so you were signed out. Try again after ${time}.`,
    noPendingTotp: "That code is no longer being set up. Scan a new one.",
    cannotRevokeCurrent: "Use Sign out to end the session you are in.",
    referenceUsed:
      "That InstaPay reference has already been recorded. Check the number, or find the payment it belongs to.",
    noCourse: "There is no course to give access to yet.",
  },

  /** The one refusal, named for the field it came from. */
  refused: {
    password: "Check your email and password and try again.",
    code: "That code didn’t match. Try the current one.",
    recoveryCode: "That code isn’t valid or was already used.",
  },
};
