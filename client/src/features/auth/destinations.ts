import type { Lang } from "../../i18n/lang";
import { hrefTo } from "../../routes/links";
import { localisedNext, pagePath } from "../../routes/paths";
import type { User } from "./auth.types";

/**
 * Where somebody goes next. Both answers, in one file.
 *
 * There are exactly two questions of this kind on the site — "they have just
 * signed in, now what?" and "they pressed Join the course, now what?" — and
 * each used to be answered wherever it came up. That is four or five
 * copies of the same ladder of conditions, in pages written weeks apart, and
 * the way it goes wrong is not that one of them is wrong today: it is that
 * the day enrolment changes, four of the five get updated.
 *
 * So both are pure functions of what the server already told us, they return
 * a path and nothing else, and every row of each is a test.
 */

/** The facts either decision rests on, and nothing else. */
export type Visitor = {
  /** The signed-in account, or null for somebody who is not signed in. */
  user: User | null;
  lang: Lang;
};

/* -- after signing in ------------------------------------------------------ */

export type AfterSignIn = {
  user: User;
  lang: Lang;
  /** The `next` from the address, untrusted. `localisedNext` is the guard. */
  next?: string | null | undefined;
  /**
   * The sign-in has not finished: this is a third device and one of the
   * others has to go first. The device screen is the stop on the way, and
   * `next` is carried through it so the journey ends where it was going.
   */
  deviceLimit?: boolean;
};

/**
 * The one answer to "signed in — now where?".
 *
 * In order, because the order is the decision:
 *
 * 1. **A third device.** Nothing else matters yet; they are not fully in.
 *    The device screen takes the same `next`, so after choosing a device to
 *    sign out they carry on to wherever this was going.
 * 2. **A `next` we are willing to follow.** Somebody who clicked a link, was
 *    asked to sign in, and should land on the thing they clicked. Whether it
 *    is safe to follow is `localisedNext`'s decision and is left exactly as
 *    strict as it was.
 * 3. **Enrolled** → the course, at the lesson they stopped on. Until the
 *    course page exists, the account page — which is where the "carry on"
 *    card lives in the meantime.
 * 4. **Not enrolled** → the account page.
 *
 * An unconfirmed address is deliberately *not* a stop here. Signing in is not
 * the moment to block somebody who has a password and a session; the
 * confirm-email page is where sign-*up* goes, and the strip under the bar
 * asks everyone else. Making sign-in a dead end for an unconfirmed address
 * would mean a student who ignored the email once could never reach their
 * account to resend it.
 */
export function afterSignIn({ user, lang, next, deviceLimit }: AfterSignIn): string {
  if (deviceLimit === true) return pagePath(lang, "devices");

  const wanted = localisedNext(lang, next);
  if (wanted !== `/${lang}` && wanted !== "/") return wanted;

  // TODO(stage D): the course, at the last lesson. One line, here.
  if (user.isEnrolled) return pagePath(lang, "account");

  return pagePath(lang, "account");
}

/* -- join the course ------------------------------------------------------- */

/**
 * The one answer to "they pressed Join the course".
 *
 * Every enrol button on the site — the navbar's, the phone buy bar's, the
 * price section's, the hero's — ends here, so there is one ladder rather than
 * one per button:
 *
 * - **Signed out** → sign up, carrying the way back, so that finishing the
 *   form lands them where they were rather than on the home page.
 * - **Signed in, address not confirmed** → the confirm-email page. Nothing
 *   can be sold to an address nobody has proved.
 * - **Signed in, confirmed, not enrolled** → the account page for now.
 * - **Enrolled** → the course.
 *
 * **The payment stage changes one line of this**: the third case becomes the
 * payment page. That is the whole reason this is a function and not four
 * copies of an `if`.
 */
export function joinCourse({ user, lang }: Visitor, from?: string): string {
  if (user === null) return hrefTo(lang, "register", { next: from ?? null });
  if (!user.emailVerified) return pagePath(lang, "confirmEmail");

  // TODO(stage D): the course itself.
  if (user.isEnrolled) return pagePath(lang, "account");

  // TODO(payment stage): this line becomes the payment page.
  return pagePath(lang, "account");
}

/**
 * What the enrol control should say.
 *
 * Beside the decision rather than inside a component, because the label and
 * the destination are one choice: a button reading "Enrol now" that goes to
 * the lessons, or "Continue learning" that goes to a price, are each the
 * wrong half of the same mistake.
 */
export function isLearner(user: User | null): boolean {
  return user !== null && user.isEnrolled;
}
