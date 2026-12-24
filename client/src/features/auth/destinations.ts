import type { Lang } from "../../i18n/lang";
import { localisedNext, pagePath } from "../../routes/paths";
import type { User } from "./auth.types";

/**
 * The payment section of the course page.
 *
 * Here rather than typed out at each of the places below, because it is the
 * same promise in all of them: whatever brought you here, you land on the
 * part of the page that takes the money, not at the top of a page you have
 * already read.
 */
export const PAY_HASH = "pay";

/** "/ar/course#pay". */
export function payHref(lang: Lang): string {
  return `${pagePath(lang, "course")}#${PAY_HASH}`;
}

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
 * 4. **Not enrolled** → the course page, at its payment section.
 *
 * The fourth used to be the account page, and the change is the point of the
 * stage this was written in. Somebody signs in *in the middle of buying*:
 * they read the page, tried a coupon, pressed the button and were asked for
 * an account. Landing them on a summary of their account afterwards makes
 * them find their way back to the price and start again; landing them on
 * `#pay` puts them back exactly where they stopped, with the coupon they had
 * already applied still applied.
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

  return payHref(lang);
}

/* -- join the course ------------------------------------------------------- */

/**
 * The one answer to "they pressed Join the course".
 *
 * Every enrol button on the site — the navbar's, the phone buy bar's, the
 * price section's, the hero's, the course page's own — ends here, so there is
 * one ladder rather than one per button. It is now two rungs:
 *
 * - **Enrolled** → the course.
 * - **Everybody else** → the course page, at its payment section.
 *
 * It used to be four, and three of them asked for something before showing
 * anything: a visitor was sent to a sign-up form, an unconfirmed address to
 * the confirm-email page. Both were the same mistake in different clothes —
 * a button that says "Join the course" answered with a form, by a site that
 * had not yet said what the course *is*, what it costs, or let anybody watch
 * a minute of it.
 *
 * The course page asks for nothing. Somebody can read all of it, watch the
 * free lessons and try a coupon with no account at all, and only the last
 * button — the one that takes money — needs one. Which is to say: the asking
 * did not go away, it moved to the one place it is worth doing, and this
 * function's job is to get everybody to that place.
 *
 * It takes no "where I was" any more, and does not need one: the destination
 * is the same page whatever button was pressed, and that page remembers what
 * was typed into it by itself.
 */
export function joinCourse({ user, lang }: Visitor): string {
  if (user !== null && user.isEnrolled) return pagePath(lang, "learn");

  return payHref(lang);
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
