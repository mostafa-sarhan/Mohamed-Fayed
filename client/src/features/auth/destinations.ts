import type { Lang } from "../../i18n/lang";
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
 * 3. **Enrolled** → the course, which itself sends them on to the lesson they
 *    stopped on. The decision about *which* lesson belongs to the server,
 *    which is the only side that knows; this one only has to get them
 *    through the right door.
 * 4. **Not enrolled** → the join page.
 *
 * The fourth is because somebody signs in *in the middle of buying*. Landing
 * them on anything else makes them find their way back to the price and start
 * again; the join page has the coupon and the way to pay they had chosen.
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

  if (user.isEnrolled) return pagePath(lang, "learn");

  return pagePath(lang, "join");
}

/* -- join the course ------------------------------------------------------- */

/**
 * The one answer to "they pressed Join the course".
 *
 * Every enrol button on the site ends here, so there is one ladder rather
 * than one per button, and it has two rungs:
 *
 * - **Enrolled** → the course.
 * - **Everybody else** → the join page, which makes the account and takes the
 *   payment on one screen. One page of ours between the home page and an open
 *   course; nothing in front of it and nothing after it.
 */
export function joinCourse({ user, lang }: Visitor): string {
  return pagePath(lang, isLearner(user) ? "learn" : "join");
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
